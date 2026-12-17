import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { assignRole, changeStatus } from "@/server/incidents/service";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { remind } from "./jobs";
import { getPublicStatus, listUpdates, publishUpdate, subscribe, unsubscribe } from "./service";
import { renderTemplate, STARTER_TEMPLATES } from "./templates";

beforeEach(resetDb);

async function setup(severity: "SEV1" | "SEV2" | "SEV3" = "SEV1") {
  const clock = fakeClock();
  const [ic, comms, responder, viewer] = await Promise.all([
    makeUser(), makeUser(), makeUser(), makeUser({ role: "VIEWER" }),
  ]);
  const service = await makeService({ name: "Payments API", key: "payments-internal-key" });
  const due = new Date(clock.now().getTime() + 30 * 60_000);
  const incident = await makeIncident({
    severity, icId: ic.id, commsId: comms.id, serviceIds: [service.id], declaredAt: clock.now(),
    nextUpdateDueAt: severity === "SEV3" ? null : due, title: "db-primary-7 disk full",
  });
  return { clock, ic, comms, responder, viewer, service, incident };
}
const received = (event: string) => prisma.notification.findMany({ where: { type: event }, include: { deliveries: true } });
const publish = (s: Awaited<ReturnType<typeof setup>>, o: Partial<Parameters<typeof publishUpdate>[1]> = {}) =>
  publishUpdate(ctxFor(s.comms, s.clock.now), { incidentId: s.incident.id, audience: "stakeholders", body: "We are on it.", ...o });

describe("publishing", () => {
  it("TC-9.1-1 stores the update, the timeline entry and the author", async () => {
    const s = await setup();
    const u = await publish(s);
    expect(u).toMatchObject({ authorId: s.comms.id, audience: "stakeholders", status: "investigating", aiGenerated: false });
    const event = await prisma.timelineEvent.findFirstOrThrow({ where: { type: "update.published" } });
    expect(event.payload).toMatchObject({ updateId: u.id, audience: "stakeholders" });
  });

  it("TC-9.1-2 hides internal updates from Viewers", async () => {
    const s = await setup();
    for (const audience of ["internal", "stakeholders", "public"] as const) await publish(s, { audience });
    expect((await listUpdates(ctxFor(s.viewer), s.incident.id)).map((u) => u.audience).sort()).toEqual(["public", "stakeholders"]);
    expect(await listUpdates(ctxFor(s.responder), s.incident.id)).toHaveLength(3);
  });

  it("TC-9.1-3 refuses Responders without a role and Viewers", async () => {
    const s = await setup();
    for (const u of [s.responder, s.viewer])
      await expect(publishUpdate(ctxFor(u), { incidentId: s.incident.id, audience: "internal", body: "x" })).rejects.toMatchObject({ code: "forbidden" });
    expect(await prisma.statusUpdate.count()).toBe(0);
  });

  it("TC-9.2-2 blocks and names unfilled or unknown placeholders", async () => {
    const s = await setup();
    await expect(publish(s, { body: "Hi {{ impact }} {{nope}}" })).rejects.toMatchObject({ fields: { body: "Fill in: impact, nope." } });
    const r = renderTemplate("{{service}} {{impact}} {{nope}}", { service: "API", impact: " " });
    expect(r).toEqual({ text: "API {{impact}} {{nope}}", missing: ["impact", "nope"] });
  });

  it("TC-9.2-1 fills every starter template", () => {
    for (const t of STARTER_TEMPLATES)
      expect(renderTemplate(t.body, { service: "API", impact: "slow", next_update: "by 10:30" }).missing).toEqual([]);
  });

  it("changes the status in the same transaction, and rolls everything back when that is refused", async () => {
    const s = await setup();
    // The Comms Lead may publish but not command while there is an IC.
    await expect(publish(s, { changeStatusTo: "identified" })).rejects.toMatchObject({ code: "forbidden" });
    expect(await prisma.statusUpdate.count()).toBe(0);
    const u = await publishUpdate(ctxFor(s.ic), { incidentId: s.incident.id, audience: "internal", body: "Found it", changeStatusTo: "identified" });
    expect(u.status).toBe("identified");
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: s.incident.id } })).status).toBe("identified");
  });
});

describe("subscribers", () => {
  it("TC-9.4-1 TC-9.4-2 sends one message, in-app and email, to a double subscriber", async () => {
    const s = await setup();
    const c = ctxFor(s.viewer);
    await subscribe(c, { incidentId: s.incident.id });
    await subscribe(c, { serviceId: s.service.id });
    await subscribe(c, { serviceId: s.service.id });
    await publish(s);
    const sent = await received("update.published");
    expect(sent.map((n) => n.userId)).toEqual([s.viewer.id]);
    expect(sent[0]!.deliveries.map((d) => d.channel).sort()).toEqual(["email", "in_app"]);
    await unsubscribe(c, { incidentId: s.incident.id });
    await unsubscribe(c, { serviceId: s.service.id });
    s.clock.addMinutes(1);
    await publish(s, { body: "Second" });
    expect(await received("update.published")).toHaveLength(1);
  });

  it("TC-9.4-3 does not send internal updates to Viewers", async () => {
    const s = await setup();
    for (const u of [s.viewer, s.responder]) await subscribe(ctxFor(u), { serviceId: s.service.id });
    await publish(s, { audience: "internal" });
    expect((await received("update.published")).map((n) => n.userId)).toEqual([s.responder.id]);
  });
});

describe("cadence", () => {
  it("TC-9.3-1 reminds the Comms Lead exactly once with two workers", async () => {
    const s = await setup();
    s.clock.addMinutes(29);
    await remind(s.clock.now);
    expect(await received("update.overdue")).toHaveLength(0);
    s.clock.addMinutes(1);
    await Promise.all([remind(s.clock.now), remind(s.clock.now), remind(s.clock.now)]);
    s.clock.addMinutes(5);
    await remind(s.clock.now);
    expect((await received("update.overdue")).map((n) => n.userId)).toEqual([s.comms.id]);
    expect(await prisma.timelineEvent.count({ where: { type: "update.overdue" } })).toBe(1);
  });

  it("TC-9.3-2 an update resets the clock, and the IC is reminded without a Comms Lead", async () => {
    const s = await setup();
    s.clock.addMinutes(29);
    await publish(s, { audience: "internal" });
    s.clock.addMinutes(29);
    await remind(s.clock.now);
    expect(await received("update.overdue")).toHaveLength(0);
    await prisma.incidentRole.deleteMany({ where: { role: "COMMS" } });
    s.clock.addMinutes(1);
    await remind(s.clock.now);
    expect((await received("update.overdue")).map((n) => n.userId)).toEqual([s.ic.id]);
    // A second missed interval reminds again.
    await publishUpdate(ctxFor(s.ic, s.clock.now), { incidentId: s.incident.id, audience: "internal", body: "Still on it" });
    s.clock.addMinutes(30);
    await remind(s.clock.now);
    expect(await received("update.overdue")).toHaveLength(2);
  });

  it("TC-9.3-3 never reminds for SEV3 or a resolved incident", async () => {
    const minor = await setup("SEV3");
    await publish(minor);
    minor.clock.addMinutes(600);
    await remind(minor.clock.now);
    expect(await received("update.overdue")).toHaveLength(0);
    await resetDb();
    const major = await setup();
    await changeStatus(ctxFor(major.ic, major.clock.now), { incidentId: major.incident.id, to: "resolved", summary: "Fixed" });
    await publish(major, { body: "All done" });
    major.clock.addMinutes(600);
    await remind(major.clock.now);
    expect(await received("update.overdue")).toHaveLength(0);
  });
});

describe("public status", () => {
  it("TC-9.5-2 exposes only public text and display names", async () => {
    const s = await setup();
    const hidden = await makeService({ name: "Ledger Batch", key: "ledger", customerFacing: false });
    await prisma.incidentService.create({ data: { incidentId: s.incident.id, serviceId: hidden.id } });
    await publish(s, { body: "Stakeholder secret" });
    const ctx = { actor: null, db: prisma, now: s.clock.now };
    expect((await getPublicStatus(ctx)).active).toEqual([]);
    await publish(s, { audience: "public", body: "Payments are slow" });
    const status = await getPublicStatus(ctx);
    expect(status.services).toEqual([{ name: "Payments API", health: "outage" }]);
    expect(status.active).toHaveLength(1);
    const json = JSON.stringify(status);
    expect(json).toContain("Payments are slow");
    for (const secret of ["db-primary-7", s.comms.name, s.ic.name, "payments-internal-key", "Ledger", "Stakeholder secret", s.incident.id])
      expect(json).not.toContain(secret);
  });
});

it("TC-9.3-1 reminds whoever is Comms Lead when the update becomes overdue", async () => {
  const s = await setup();
  const next = await makeUser();
  await assignRole(ctxFor(s.ic), { incidentId: s.incident.id, role: "COMMS", userId: next.id });
  s.clock.addMinutes(31);
  await remind(s.clock.now);
  expect((await received("update.overdue")).map((n) => n.userId)).toEqual([next.id]);
});
