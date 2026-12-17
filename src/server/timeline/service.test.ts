import { beforeEach, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { inTx, systemCtx } from "@/lib/ctx";
import { ctxFor, fakeClock, makeIncident, makeUser, resetDb } from "@/test/helpers";
import { describeEvent } from "./describe";
import { EVENTS } from "./events";
import { addNote, editNote, exportMarkdown, listEvents, recordEvent, setHighlighted } from "./service";

beforeEach(resetDb);

const SAMPLE: Record<string, unknown> = {
  alertId: "a", title: "T", service: "S", severity: "SEV1", user: "Asha", level: 1, pageId: "p", reason: "timeout", automatic: true,
  from: "2026-12-17T10:00:00.000Z", to: "2026-12-17T10:00:00.000Z", mitigated: true, summary: "Fixed", previousResolvedAt: "", field: "title", role: "IC",
  taskId: "t", owner: "Asha", followUp: false, decisionId: "d", decision: "D", rationale: "R", updateId: "u", audience: "public", body: "B",
  dueAt: "2026-12-17T10:00:00.000Z", text: "N",
};
it("TC-10.1-3 every event type has a display text", () => {
  for (const type of Object.keys(EVENTS)) {
    const text = describeEvent(type, SAMPLE, "Ravi");
    expect(text, type).not.toBe(type.replaceAll("_", " "));
    expect(text, type).not.toMatch(/undefined|null|\[object/);
  }
});

it("TC-10.1-4 100 repeats of one alert give one entry with the count", async () => {
  const inc = await makeIncident();
  for (let count = 1; count <= 100; count++)
    await inTx(systemCtx(), (c) => recordEvent(c, { incidentId: inc.id, type: "alert.linked", payload: { alertId: "a", title: "5xx", service: "pay", severity: "critical", count } }));
  const events = await listEvents(ctxFor(await makeUser()), inc.id);
  expect(events).toHaveLength(1);
  expect(events[0].text).toContain("×100");
});

it("TC-10.2-2 a Viewer cannot write, and does not see internal updates", async () => {
  const [viewer, user, inc] = [await makeUser({ role: "VIEWER" }), await makeUser(), await makeIncident()];
  for (const audience of ["internal", "public"])
    await recordEvent(ctxFor(user), { incidentId: inc.id, type: "update.published", payload: { updateId: "u", audience, body: `${audience} text` } });
  const [internal] = await listEvents(ctxFor(user), inc.id);
  await expect(addNote(ctxFor(viewer), { incidentId: inc.id, text: "x" })).rejects.toMatchObject({ status: 403 });
  await expect(setHighlighted(ctxFor(viewer), { eventId: internal.id, highlighted: true })).rejects.toMatchObject({ status: 403 });
  expect((await listEvents(ctxFor(viewer), inc.id)).map((e) => e.text)).toEqual([expect.stringContaining("public text")]);
  expect((await exportMarkdown(ctxFor(viewer), inc.id)).markdown).not.toContain("internal text");
  expect(await listEvents(ctxFor(user), inc.id)).toHaveLength(2);
});

it("TC-10.2-3 and TC-10.5-1 a back-dated note sorts by its time, is marked, and exports in order", async () => {
  const [user, inc, clock] = [await makeUser({ name: "Ravi" }), await makeIncident(), fakeClock()];
  const ctx = ctxFor(user, clock.now);
  const now = await addNote(ctx, { incidentId: inc.id, text: "now" });
  const before = await addNote(ctx, { incidentId: inc.id, text: "before", occurredAt: new Date("2026-12-17T09:30:00Z") });
  await setHighlighted(ctx, { eventId: before, highlighted: true });
  const events = await listEvents(ctx, inc.id);
  expect(events.map((e) => [e.id, e.addedLater])).toEqual([[before, true], [now, false]]);
  expect((await listEvents(ctx, inc.id, { highlighted: true })).map((e) => e.id)).toEqual([before]);
  expect((await listEvents(ctx, inc.id, { latest: 1 })).map((e) => e.id)).toEqual([now]);
  expect((await exportMarkdown(ctx, inc.id)).markdown).toMatch(/## 2026-12-17\n\n- \*\*09:30\*\* Ravi: before _\(highlight, added later\)_\n- \*\*10:00\*\* Ravi: now/);
  await expect(addNote(ctx, { incidentId: inc.id, text: "x", occurredAt: new Date("2026-12-17T11:00:00Z") })).rejects.toMatchObject({ status: 422 });
});

it("TC-10.4-1 editing a note twice keeps both earlier versions, for its author only", async () => {
  const [user, admin, inc] = [await makeUser(), await makeUser({ role: "ADMIN" }), await makeIncident()];
  const eventId = await addNote(ctxFor(user), { incidentId: inc.id, text: "one" });
  await editNote(ctxFor(user), { eventId, text: "two" });
  await editNote(ctxFor(user), { eventId, text: "three" });
  const [e] = await listEvents(ctxFor(user), inc.id);
  expect([e.note, ...e.revisions.map((r) => r.text)]).toEqual(["three", "one", "two"]);
  await expect(editNote(ctxFor(admin), { eventId, text: "x" })).rejects.toMatchObject({ status: 403 });
});

it("TC-10.4-2 system entries cannot be edited, and nothing can be deleted", async () => {
  const [user, inc] = [await makeUser(), await makeIncident()];
  const eventId = await recordEvent(ctxFor(user), { incidentId: inc.id, type: "responder.added", payload: { user: "Asha" } });
  await expect(editNote(ctxFor(user), { eventId, text: "x" })).rejects.toMatchObject({ status: 409 });
  await expect(prisma.$executeRaw`DELETE FROM timeline_events`).rejects.toThrow();
});
