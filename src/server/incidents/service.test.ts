import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { systemCtx } from "@/lib/ctx";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { listIncidents } from "./queries";
import { isBackward, STATUSES, TRANSITIONS } from "./rules";
import {
  addResponders, assignRole, changeSeverity, changeStatus, declareIncident, deleteIncident, linkAlert, onAcknowledged, updateIncident,
} from "./service";

const m = vi.hoisted(() => ({
  startPaging: vi.fn(), cancelPages: vi.fn(), pageTeam: vi.fn(), createForIncident: vi.fn(), notify: vi.fn(), convertToFollowUps: vi.fn(),
}));
vi.mock("@/server/oncall/service", () => ({ startPaging: m.startPaging, cancelPages: m.cancelPages, pageTeam: m.pageTeam, getOnCall: vi.fn() }));
vi.mock("@/server/postmortem/service", () => ({ createForIncident: m.createForIncident }));
vi.mock("@/server/notifications/service", () => ({ notify: m.notify }));
vi.mock("@/server/tasks/service", () => ({ convertToFollowUps: m.convertToFollowUps }));

beforeEach(async () => {
  vi.resetAllMocks();
  await resetDb();
});

const makeAlert = (serviceId: string, at = new Date("2026-12-17T10:02:00Z")) =>
  prisma.alert.create({
    data: {
      serviceId, source: "datadog", fingerprint: "f", title: "5xx > 10%", severity: "critical",
      occurredAt: at, receivedAt: new Date(at.getTime() + 5000), lastSeenAt: at, rawPayload: {},
    },
  });
const types = async (incidentId: string) =>
  (await prisma.timelineEvent.findMany({ where: { incidentId }, orderBy: [{ occurredAt: "asc" }, { seq: "asc" }] })).map((e) => e.type);
const code = (c: string) => expect.objectContaining({ code: c });

describe("declare", () => {
  it("TC-6.1-3 an auto-declared SEV1 has no IC, and the first person to ack becomes IC", async () => {
    const [a, b, service] = [await makeUser(), await makeUser(), await makeService()];
    const alert = await makeAlert(service.id);
    const clock = fakeClock(new Date("2026-12-17T10:09:00Z"));
    const ctx = systemCtx(clock.now);
    const inc = await declareIncident(ctx, { title: "Down", severity: "SEV1", serviceIds: [], alertId: alert.id });
    expect(inc).toMatchObject({ startedAt: alert.occurredAt, detectedAt: alert.receivedAt, detectionSource: "auto", nextUpdateDueAt: new Date("2026-12-17T10:39:00Z") });
    expect(await prisma.incidentRole.count()).toBe(0);
    expect(m.startPaging).toHaveBeenCalledWith(expect.anything(), { alertId: alert.id, incidentId: inc.id, policyId: service.escalationPolicyId });
    await onAcknowledged(ctx, { incidentId: inc.id, userId: a.id });
    clock.addMinutes(3);
    await onAcknowledged(ctx, { incidentId: inc.id, userId: b.id });
    const roles = await prisma.incidentRole.findMany({ orderBy: { assignedAt: "asc" } });
    expect(roles.map((r) => [r.userId, r.role])).toEqual([[a.id, "IC"], [b.id, "RESPONDER"]]);
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: inc.id } })).acknowledgedAt).toEqual(new Date("2026-12-17T10:09:00Z"));
    // TC-10.3-1: the first entry is the alert, at the time it happened.
    expect((await types(inc.id)).slice(0, 2)).toEqual(["alert.linked", "incident.declared"]);
  });

  it("TC-6.1-4 declaring twice at once from one alert gives one incident", async () => {
    const [user, service] = [await makeUser(), await makeService()];
    const alert = await makeAlert(service.id);
    const go = () => declareIncident(ctxFor(user), { title: "Down", severity: "SEV2", serviceIds: [service.id], alertId: alert.id });
    const [x, y] = await Promise.all([go(), go()]);
    expect(x.id).toBe(y.id);
    expect(await prisma.incident.count()).toBe(1);
    expect(m.startPaging).toHaveBeenCalledTimes(1);
  });

  it("TC-6.1-5 an active page of the alert joins the incident instead of paging again", async () => {
    const [user, service] = [await makeUser({ name: "Asha" }), await makeService()];
    const alert = await makeAlert(service.id);
    const page = await prisma.page.create({
      data: { chainId: crypto.randomUUID(), alertId: alert.id, policyId: service.escalationPolicyId, userId: user.id, level: 1, sentAt: alert.receivedAt, escalateAt: new Date() },
    });
    const inc = await declareIncident(ctxFor(user), { title: "Down", severity: "SEV1", serviceIds: [service.id], alertId: alert.id });
    expect(m.startPaging).not.toHaveBeenCalled();
    expect((await prisma.page.findUniqueOrThrow({ where: { id: page.id } })).incidentId).toBe(inc.id);
    expect((await types(inc.id)).slice(0, 3)).toEqual(["alert.linked", "page.sent", "incident.declared"]);
  });

  it("TC-6.1-6 a Viewer cannot declare, and SEV3 does not page", async () => {
    const [viewer, user, service] = [await makeUser({ role: "VIEWER" }), await makeUser(), await makeService()];
    const input = { title: "Slow", severity: "SEV3" as const, serviceIds: [service.id] };
    await expect(declareIncident(ctxFor(viewer), input)).rejects.toEqual(code("forbidden"));
    const inc = await declareIncident(ctxFor(user), input);
    expect(inc.nextUpdateDueAt).toBeNull();
    expect(m.startPaging).not.toHaveBeenCalled();
    await expect(declareIncident(ctxFor(user), { ...input, serviceIds: [] })).rejects.toEqual(code("invalid_payload"));
  });

  it("links a second alert once, and refuses an alert of another incident", async () => {
    const [s1, s2] = [await makeService(), await makeService()];
    const [inc, other] = [await makeIncident({ serviceIds: [s1.id] }), await makeIncident()];
    const alert = await makeAlert(s2.id);
    await linkAlert(systemCtx(), { incidentId: inc.id, alertId: alert.id });
    await linkAlert(systemCtx(), { incidentId: inc.id, alertId: alert.id });
    expect(await prisma.incidentService.count({ where: { incidentId: inc.id } })).toBe(2);
    expect(await types(inc.id)).toEqual(["alert.linked"]);
    await expect(linkAlert(systemCtx(), { incidentId: other.id, alertId: alert.id })).rejects.toEqual(code("conflict"));
  });
});

describe("status", () => {
  it("TC-6.3-1 the transitions table", () => {
    const legal = STATUSES.flatMap((a) => STATUSES.filter((b) => TRANSITIONS[a].includes(b)).map((b) => `${a[0]}${a[1]}>${b[0]}${b[1]}${isBackward(a, b) ? "*" : ""}`));
    expect(legal).toEqual(["in>id", "in>mo", "in>re", "id>in*", "id>mo", "id>re", "mo>in*", "mo>id*", "mo>re", "re>in*"]);
  });

  it("TC-6.2-1 a full lifecycle fills the timestamps in order; TC-6.3-3 and TC-6.3-4 resolve and reopen", async () => {
    const [ic, service, clock] = [await makeUser(), await makeService(), fakeClock()];
    const ctx = ctxFor(ic, clock.now);
    const inc = await declareIncident(ctx, { title: "Down", severity: "SEV1", serviceIds: [service.id] });
    clock.addMinutes(1);
    await onAcknowledged(ctx, { incidentId: inc.id, userId: ic.id });
    clock.addMinutes(1);
    await expect(changeStatus(ctx, { incidentId: inc.id, to: "resolved" })).rejects.toEqual(code("invalid_payload"));
    const done = await changeStatus(ctx, { incidentId: inc.id, to: "resolved", summary: "Rolled back" });
    expect(done).toMatchObject({ resolvedAt: clock.now(), mitigatedAt: clock.now(), nextUpdateDueAt: null });
    expect(done.acknowledgedAt!.getTime()).toBeLessThan(done.resolvedAt!.getTime());
    expect(m.cancelPages).toHaveBeenCalledWith(expect.anything(), { incidentId: inc.id });
    expect(m.createForIncident).toHaveBeenCalledWith(expect.anything(), { incidentId: inc.id, ownerId: ic.id });
    await expect(changeStatus(ctx, { incidentId: inc.id, to: "investigating" })).rejects.toEqual(code("invalid_payload"));
    const open = await changeStatus(ctx, { incidentId: inc.id, to: "investigating", reason: "It is back" });
    expect(open.resolvedAt).toBeNull();
    expect(open.nextUpdateDueAt).not.toBeNull();
    expect((await types(inc.id)).slice(-2)).toEqual(["incident.resolved", "incident.reopened"]);
  });

  it("TC-6.3-2 a backward move needs a reason and the IC", async () => {
    const [ic, other] = [await makeUser(), await makeUser()];
    const inc = await makeIncident({ status: "monitoring", icId: ic.id });
    await expect(changeStatus(ctxFor(ic), { incidentId: inc.id, to: "identified", reason: "  " })).rejects.toEqual(code("invalid_payload"));
    await expect(changeStatus(ctxFor(other), { incidentId: inc.id, to: "identified", reason: "x" })).rejects.toEqual(code("forbidden"));
    expect((await changeStatus(ctxFor(ic), { incidentId: inc.id, to: "identified", reason: "x" })).status).toBe("identified");
  });

  it("TC-6.4-2 resolving a SEV1 without an IC is refused, and a failed postmortem rolls the resolve back", async () => {
    const ic = await makeUser();
    const [bare, inc] = [await makeIncident(), await makeIncident({ icId: ic.id })];
    await expect(changeStatus(ctxFor(ic), { incidentId: bare.id, to: "resolved", summary: "x" })).rejects.toEqual(code("ic_required"));
    m.createForIncident.mockRejectedValueOnce(new Error("boom"));
    await expect(changeStatus(ctxFor(ic), { incidentId: inc.id, to: "resolved", summary: "x" })).rejects.toThrow("boom");
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: inc.id } })).status).toBe("investigating");
    // TC-10.1-2
    expect(await types(inc.id)).toEqual([]);
  });
});

describe("people", () => {
  it("TC-6.4-3 a new IC replaces the old one, and a Viewer cannot be assigned", async () => {
    const [a, b, v] = [await makeUser(), await makeUser(), await makeUser({ role: "VIEWER" })];
    const inc = await makeIncident({ icId: a.id });
    await expect(assignRole(ctxFor(b), { incidentId: inc.id, role: "IC", userId: b.id })).rejects.toEqual(code("forbidden"));
    await expect(assignRole(ctxFor(a), { incidentId: inc.id, role: "COMMS", userId: v.id })).rejects.toEqual(code("invalid_payload"));
    await assignRole(ctxFor(a), { incidentId: inc.id, role: "IC", userId: b.id });
    expect((await prisma.incidentRole.findMany({ where: { role: "IC" } })).map((r) => r.userId)).toEqual([b.id]);
    expect(m.notify).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: "incident.role_assigned", recipientIds: [b.id] }));
  });

  it("two people taking IC at once leaves one IC", async () => {
    const [a, b] = [await makeUser(), await makeUser()];
    const inc = await makeIncident();
    const r = await Promise.allSettled([a, b].map((u) => assignRole(ctxFor(u), { incidentId: inc.id, role: "IC", userId: u.id })));
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await prisma.incidentRole.count({ where: { role: "IC" } })).toBe(1);
  });

  it("TC-6.5-1 and TC-6.5-2 a team pages its on-call user, and nobody is added twice", async () => {
    const [ic, onCall] = [await makeUser(), await makeUser()];
    const [inc, team, empty] = [await makeIncident({ icId: ic.id }), await prisma.team.create({ data: { name: "Payments" } }), await prisma.team.create({ data: { name: "Empty" } })];
    m.pageTeam.mockImplementation(async (_c, i) => (i.teamId === team.id ? onCall.id : null));
    const r = await addResponders(ctxFor(ic), { incidentId: inc.id, teamIds: [team.id, empty.id] });
    expect(r.teamsWithoutOnCall).toEqual(["Empty"]);
    await addResponders(ctxFor(ic), { incidentId: inc.id, userIds: [onCall.id, ic.id] });
    expect(await prisma.incidentRole.count()).toBe(2);
    expect(await types(inc.id)).toEqual(["responder.added"]);
  });
});

describe("edits", () => {
  it("TC-6.6-1 raising severity needs a reason, is logged, and starts paging only while nobody has acked", async () => {
    const [user, service] = [await makeUser(), await makeService()];
    const at = new Date("2026-12-17T10:00:00Z");
    const inc = await makeIncident({ severity: "SEV3", serviceIds: [service.id], declaredAt: at });
    await expect(changeSeverity(ctxFor(user), { incidentId: inc.id, to: "SEV1", reason: "" })).rejects.toEqual(code("invalid_payload"));
    const up = await changeSeverity(ctxFor(user), { incidentId: inc.id, to: "SEV1", reason: "Everyone is affected" });
    expect(up.nextUpdateDueAt).toEqual(new Date("2026-12-17T10:30:00Z"));
    expect(m.startPaging).toHaveBeenCalledTimes(1);
    expect(await types(inc.id)).toEqual(["incident.severity_changed", "role.assigned"]);
    const acked = await makeIncident({ severity: "SEV3", serviceIds: [service.id], acknowledgedAt: at });
    await changeSeverity(ctxFor(user), { incidentId: acked.id, to: "SEV2", reason: "Worse" });
    expect(m.startPaging).toHaveBeenCalledTimes(1);
  });

  it("TC-6.6-2 only the IC changes severity once there is one", async () => {
    const [ic, other] = [await makeUser(), await makeUser()];
    const inc = await makeIncident({ icId: ic.id });
    await expect(changeSeverity(ctxFor(other), { incidentId: inc.id, to: "SEV3", reason: "x" })).rejects.toEqual(code("forbidden"));
  });

  it("TC-6.2-2 the start time moves earlier only", async () => {
    const ic = await makeUser();
    const inc = await makeIncident({ icId: ic.id, declaredAt: new Date("2026-12-17T10:00:00Z") });
    await expect(updateIncident(ctxFor(ic), { incidentId: inc.id, version: 1, startedAt: new Date("2026-12-17T10:01:00Z") })).rejects.toEqual(code("invalid_payload"));
    await updateIncident(ctxFor(ic), { incidentId: inc.id, version: 1, startedAt: new Date("2026-12-17T09:40:00Z") });
    expect(await types(inc.id)).toEqual(["incident.start_time_changed"]);
  });

  it("TC-6.N-1 two edits from one version: the second gets 409", async () => {
    const user = await makeUser();
    const inc = await makeIncident();
    const r = await Promise.allSettled(["A", "B"].map((title) => updateIncident(ctxFor(user), { incidentId: inc.id, version: 1, title })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.find((x) => x.status === "rejected")).toMatchObject({ reason: { status: 409, code: "stale_version" } });
    expect(await types(inc.id)).toHaveLength(1);
  });

  it("TC-6.7-1 a placeholder war room exists and a javascript: link is refused", async () => {
    const [user, service] = [await makeUser(), await makeService()];
    const inc = await declareIncident(ctxFor(user), { title: "Down", severity: "SEV3", serviceIds: [service.id] });
    expect(inc.warRoomUrl).toMatch(/^https:/);
    await expect(updateIncident(ctxFor(user), { incidentId: inc.id, version: inc.version, warRoomUrl: "javascript:alert(1)" })).rejects.toEqual(code("invalid_payload"));
  });
});

it("TC-6.8-1 filters combine, active incidents come first, and deleted ones are hidden", async () => {
  const [admin, user, service] = [await makeUser({ role: "ADMIN" }), await makeUser(), await makeService({ key: "pay" })];
  const at = (d: string) => new Date(`2026-12-${d}T10:00:00Z`);
  const old = await makeIncident({ title: "Checkout slow", serviceIds: [service.id], declaredAt: at("01") });
  await makeIncident({ title: "Checkout down", status: "resolved", resolvedAt: at("11"), serviceIds: [service.id], declaredAt: at("10") });
  const gone = await makeIncident({ title: "Checkout gone", serviceIds: [service.id] });
  await expect(deleteIncident(ctxFor(user), gone.id)).rejects.toEqual(code("forbidden"));
  await deleteIncident(ctxFor(admin), gone.id);
  const titles = async (f: Parameters<typeof listIncidents>[1]) => (await listIncidents(ctxFor(user), f)).items.map((i) => i.title);
  expect(await titles({ q: "checkout", service: "pay" })).toEqual(["Checkout slow", "Checkout down"]);
  expect(await titles({ q: "CHECKOUT", status: "resolved", severity: "SEV1", from: "2026-12-10", to: "2026-12-10" })).toEqual(["Checkout down"]);
  expect(await titles({ q: `INC-${old.number}` })).toEqual(["Checkout slow"]);
  expect(await titles({ service: "other" })).toEqual([]);
});
