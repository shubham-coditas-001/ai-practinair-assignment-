import { beforeEach, expect, it, vi } from "vitest";
import { inTx, systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { ctxFor, fakeClock, jobsIn, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { escalate, sweep } from "./jobs";
import { ackAlert, ackPage, cancelPages, escalatePage, pageTeam, startPaging } from "./service";

const onAcknowledged = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/server/incidents/service", () => ({ onAcknowledged }));
beforeEach(async () => {
  await resetDb();
  onAcknowledged.mockClear();
});

async function setup(n = 2, withIncident = true) {
  const clock = fakeClock();
  const admin = await makeUser({ role: "ADMIN" });
  const users = [];
  for (let i = 0; i < n; i++) users.push(await makeUser());
  const service = await makeService({ levelUserIds: users.map((u) => u.id) });
  const incident = withIncident ? await makeIncident({ serviceIds: [service.id] }) : null;
  const alert = await prisma.alert.create({
    data: { serviceId: service.id, source: "test", fingerprint: "f", title: "5xx", severity: "critical", occurredAt: clock.now(), lastSeenAt: clock.now(), rawPayload: {}, incidentId: incident?.id },
  });
  await startPaging(systemCtx(clock.now), { alertId: alert.id, policyId: service.escalationPolicyId });
  return { clock, admin, users, service, incident, alert, page: await prisma.page.findFirstOrThrow() };
}
const pages = () => prisma.page.findMany({ orderBy: [{ level: "asc" }, { repeat: "asc" }], select: { level: true, repeat: true, status: true } });
const events = async () => (await prisma.timelineEvent.findMany({ orderBy: { seq: "asc" } })).map((e) => e.type);

it("TC-3.4-1 no ack in 5 minutes pages level 2 and records it", async () => {
  const s = await setup();
  expect((await jobsIn("page.escalate"))[0].start_after).toEqual(s.page.escalateAt);
  s.clock.addMinutes(4);
  await escalate({ pageId: s.page.id }, s.clock.now);
  expect(await prisma.page.count()).toBe(1);
  s.clock.addMinutes(1);
  await escalate({ pageId: s.page.id }, s.clock.now);
  expect(await pages()).toEqual([{ level: 1, repeat: 0, status: "escalated" }, { level: 2, repeat: 0, status: "sent" }]);
  expect(await events()).toEqual(["page.sent", "page.escalated", "page.sent"]);
});

it("TC-3.4-2 an ack before the timeout stops the chain, acks the alert and calls the incident", async () => {
  const s = await setup();
  s.clock.addMinutes(4);
  await ackPage(ctxFor(s.users[0], s.clock.now), { pageId: s.page.id, byUserId: s.users[0].id });
  s.clock.addMinutes(5);
  await escalate({ pageId: s.page.id }, s.clock.now);
  await sweep(s.clock.now);
  expect(await pages()).toEqual([{ level: 1, repeat: 0, status: "acknowledged" }]);
  expect(await prisma.alert.findFirst()).toMatchObject({ status: "acked", ackedById: s.users[0].id });
  expect(onAcknowledged).toHaveBeenCalledWith(expect.anything(), { incidentId: s.incident!.id, userId: s.users[0].id });
});

it("TC-3.4-3 concurrent ack, timeout and sweep: exactly one ack, level 2 at most once", async () => {
  for (let round = 0; round < 8; round++) {
    await resetDb();
    const s = await setup(3);
    s.clock.addMinutes(5);
    const ctx = ctxFor(s.users[0], s.clock.now);
    const ack = () => ackPage(ctx, { pageId: s.page.id, byUserId: s.users[0].id });
    const timeout = () => escalate({ pageId: s.page.id }, s.clock.now);
    const work = [timeout, ack, () => sweep(s.clock.now), timeout, ack];
    const results = await Promise.allSettled((round % 2 ? work : [...work].reverse()).map((f) => f()));
    expect(results.filter((r) => r.status === "rejected")).toEqual([]);
    const all = await pages();
    // The ack always stops the chain, whether it lands on level 1 or on the freshly sent level 2.
    expect(all.filter((p) => p.status === "acknowledged")).toHaveLength(1);
    expect(all.filter((p) => p.status === "sent")).toHaveLength(0);
    expect(all.filter((p) => p.level === 2).length).toBeLessThanOrEqual(1);
    expect(all.filter((p) => p.level === 3)).toHaveLength(0);
    expect((await events()).filter((e) => e === "page.acknowledged")).toHaveLength(1);
  }
});

it("TC-3.4-3b concurrent resolve and timeout never leave an active page", async () => {
  for (let round = 0; round < 8; round++) {
    await resetDb();
    const s = await setup();
    s.clock.addMinutes(5);
    const resolve = () =>
      inTx(systemCtx(s.clock.now), async (c) => {
        await c.db.incident.update({ where: { id: s.incident!.id }, data: { status: "resolved" } });
        await cancelPages(c, { incidentId: s.incident!.id });
      });
    const timeout = () => escalate({ pageId: s.page.id }, s.clock.now);
    await Promise.all(round % 2 ? [timeout(), resolve()] : [resolve(), timeout()]);
    expect(await prisma.page.count({ where: { status: "sent" } })).toBe(0);
  }
});

it("TC-3.4-3c concurrent starts create one chain", async () => {
  const s = await setup();
  await cancelPages(systemCtx(), { alertId: s.alert.id });
  const i = { policyId: s.service.escalationPolicyId };
  await Promise.all([
    startPaging(systemCtx(), { ...i, alertId: s.alert.id }), startPaging(systemCtx(), { ...i, alertId: s.alert.id }), startPaging(systemCtx(), { ...i, incidentId: s.incident!.id }),
  ]);
  expect(await prisma.page.count({ where: { status: "sent" } })).toBe(1);
});

it("TC-3.4-4 the sweep escalates when the job is lost", async () => {
  const s = await setup(2, false);
  await prisma.$executeRawUnsafe("DELETE FROM pgboss.job");
  s.clock.addMinutes(6);
  await sweep(s.clock.now);
  expect(await pages()).toEqual([{ level: 1, repeat: 0, status: "escalated" }, { level: 2, repeat: 0, status: "sent" }]);
  expect(await events()).toEqual([]);
});

it("TC-3.4-5 running the job twice, even in parallel, creates one level-2 page", async () => {
  const s = await setup(3);
  s.clock.addMinutes(5);
  await Promise.all([1, 2, 3, 4].map(() => escalate({ pageId: s.page.id }, s.clock.now)));
  await escalate({ pageId: s.page.id }, s.clock.now);
  expect((await pages()).map((p) => p.level)).toEqual([1, 2]);
  expect(await prisma.notification.count({ where: { type: "page" } })).toBe(2);
});

it("TC-3.4-6 the last level repeats 3 times, then Admins are told; a late ack still works", async () => {
  const s = await setup(1);
  for (let i = 0; i < 6; i++) {
    s.clock.addMinutes(5);
    await sweep(s.clock.now);
  }
  expect((await pages()).map((p) => [p.repeat, p.status])).toEqual([0, 1, 2, 3].map((r) => [r, "escalated"]));
  expect((await events()).filter((e) => e === "page.exhausted")).toHaveLength(1);
  expect(await prisma.notification.findMany({ where: { type: "escalation.exhausted" } })).toMatchObject([{ userId: s.admin.id }]);
  expect((await ackPage(systemCtx(s.clock.now), { pageId: s.page.id, byUserId: s.users[0].id })).status).toBe("acknowledged");
});

it("TC-3.4-7 nobody on call at level 1 pages level 2 at once and tells Admins", async () => {
  const admin = await makeUser({ role: "ADMIN" });
  const [gone, b] = [await makeUser({ active: false }), await makeUser()];
  const service = await makeService({ levelUserIds: [gone.id, b.id] });
  const incident = await makeIncident();
  await startPaging(systemCtx(), { incidentId: incident.id, policyId: service.escalationPolicyId });
  expect(await prisma.page.findMany()).toMatchObject([{ level: 2, userId: b.id, status: "sent" }]);
  expect(await prisma.notification.count({ where: { type: "escalation.exhausted", userId: admin.id } })).toBe(1);
});

it("TC-3.4-8 a resolved alert cancels its page and it never escalates", async () => {
  const s = await setup(2, false);
  await cancelPages(systemCtx(), { alertId: s.alert.id });
  s.clock.addMinutes(10);
  await escalate({ pageId: s.page.id }, s.clock.now);
  expect(await pages()).toEqual([{ level: 1, repeat: 0, status: "cancelled" }]);
});

it("TC-5.4-4 a second ack keeps the first person and time", async () => {
  const s = await setup();
  const first = await ackPage(systemCtx(s.clock.now), { pageId: s.page.id, byUserId: s.users[0].id });
  s.clock.addMinutes(1);
  expect(await ackPage(systemCtx(s.clock.now), { pageId: s.page.id, byUserId: s.users[1].id })).toEqual(first);
  expect(onAcknowledged).toHaveBeenCalledTimes(1);
});

it("a failing incident step rolls the whole ack back, so escalation continues", async () => {
  const s = await setup();
  onAcknowledged.mockRejectedValueOnce(new Error("boom"));
  await expect(ackPage(systemCtx(s.clock.now), { pageId: s.page.id, byUserId: s.users[0].id })).rejects.toThrow("boom");
  expect((await pages())[0].status).toBe("sent");
});

it("TC-5.4-5 manual escalation is immediate; viewers may not ack or escalate", async () => {
  const s = await setup();
  const viewer = await makeUser({ role: "VIEWER" });
  await expect(escalatePage(ctxFor(viewer), { pageId: s.page.id, reason: "manual" })).rejects.toMatchObject({ status: 403 });
  await expect(ackPage(ctxFor(viewer), { pageId: s.page.id, byUserId: viewer.id })).rejects.toMatchObject({ status: 403 });
  await escalatePage(ctxFor(s.users[0], s.clock.now), { pageId: s.page.id, reason: "manual" });
  expect((await pages()).map((p) => p.status)).toEqual(["escalated", "sent"]);
  await expect(escalatePage(ctxFor(s.users[0]), { pageId: s.page.id, reason: "manual" })).rejects.toMatchObject({ status: 409 });
});

it("ackAlert acks the alert with and without a chain", async () => {
  const s = await setup();
  await ackAlert(ctxFor(s.users[1], s.clock.now), { alertId: s.alert.id, byUserId: s.users[1].id });
  expect(await pages()).toEqual([{ level: 1, repeat: 0, status: "acknowledged" }]);
  const free = await prisma.alert.create({
    data: { serviceId: s.service.id, source: "t", fingerprint: "g", title: "x", severity: "info", occurredAt: s.clock.now(), lastSeenAt: s.clock.now(), rawPayload: {} },
  });
  await ackAlert(ctxFor(s.users[1]), { alertId: free.id, byUserId: s.users[1].id });
  expect((await prisma.alert.findUniqueOrThrow({ where: { id: free.id } })).status).toBe("acked");
});

it("pageTeam pages the team's on-call user once, or returns null", async () => {
  const s = await setup();
  const ctx = ctxFor(s.users[0], s.clock.now);
  const i = { incidentId: s.incident!.id, teamId: s.service.teamId };
  expect(await pageTeam(ctx, i)).toBeNull();
  const u = await makeUser();
  await prisma.schedule.create({ data: { teamId: i.teamId, name: "S", layers: { create: { startAt: new Date("2026-12-01"), users: { create: { userId: u.id, position: 0 } } } } } });
  expect(await pageTeam(ctx, i)).toBe(u.id);
  expect(await pageTeam(ctx, i)).toBe(u.id);
  expect(await prisma.page.count({ where: { userId: u.id } })).toBe(1);
});
