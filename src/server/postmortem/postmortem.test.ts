import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";
import { ctxFor, fakeClock, makeIncident, makeUser, resetDb } from "@/test/helpers";
import { postmortemDueAt } from "./due";
import { remind } from "./jobs";
import { exportMarkdown } from "./markdown";
import { SECTIONS, type SectionKey } from "./sections";
import {
  addComment, createForIncident, getPostmortem, publish, reopen, requestPostmortem, resolveComment, SectionConflictError, submitForReview, updateSection,
} from "./service";

vi.mock("@/server/notifications/service", () => ({ notify: vi.fn(async () => {}) }));
const sent = vi.mocked(notify);

beforeEach(async () => {
  await resetDb();
  sent.mockClear();
});

async function setup() {
  const clock = fakeClock(); // Thursday 17 December 2026, 10:00 UTC
  const ic = await makeUser();
  const incident = await makeIncident({
    icId: ic.id, status: "resolved", declaredAt: new Date("2026-12-17T09:00:00Z"), resolvedAt: new Date("2026-12-17T10:00:00Z"),
  });
  const ctx = ctxFor(ic, clock.now);
  const id = await createForIncident(ctx, { incidentId: incident.id, ownerId: ic.id });
  return { clock, ic, incident, ctx, id };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const write = (s: Setup, section: SectionKey, text: string) => updateSection(s.ctx, { postmortemId: s.id, section, text, base: "" });
async function completeAndSubmit(s: Setup) {
  await write(s, "summary", "Payments failed.");
  await write(s, "impactUsers", "4,000 users");
  await write(s, "rootCause", "No connection limit.");
  await prisma.task.create({ data: { incidentId: s.incident.id, title: "Add a limit", ownerId: s.ic.id, isFollowUp: true } });
  await submitForReview(s.ctx, s.id);
}

it("TC-11.1-1 creates a draft owned by the IC and tells them", async () => {
  const s = await setup();
  const pm = await prisma.postmortem.findUniqueOrThrow({ where: { id: s.id } });
  expect([pm.status, pm.ownerId, pm.required, pm.dueAt.toISOString()]).toEqual(["draft", s.ic.id, true, "2026-12-24T23:59:59.999Z"]);
  expect(sent.mock.calls.map((c) => c[1].event)).toEqual(["postmortem.assigned"]);
});

it("TC-11.1-2 due five working days later at the end of the owner's day", () => {
  const due = (iso: string, tz = "UTC") => postmortemDueAt(new Date(iso), tz).toISOString();
  expect(due("2026-12-17T10:00:00Z")).toBe("2026-12-24T23:59:59.999Z"); // Thursday -> Thursday
  expect(due("2026-12-19T10:00:00Z")).toBe("2026-12-25T23:59:59.999Z"); // Saturday -> Friday
  // 20:00 UTC on Thursday is already Friday in Kolkata.
  expect(due("2026-12-17T20:00:00Z", "Asia/Kolkata")).toBe("2026-12-25T18:29:59.999Z");
  // Clocks move forward on 8 March 2026 in New York.
  expect(due("2026-03-06T17:00:00Z", "America/New_York")).toBe("2026-03-14T03:59:59.999Z");
});

it("TC-11.1-4 resolving again keeps one postmortem and its text, back in draft", async () => {
  const s = await setup();
  await completeAndSubmit(s);
  await publish(s.ctx, s.id);
  await prisma.incident.update({ where: { id: s.incident.id }, data: { resolvedAt: new Date("2026-12-18T10:00:00Z") } });
  expect(await createForIncident(s.ctx, { incidentId: s.incident.id, ownerId: s.ic.id })).toBe(s.id);
  const all = await prisma.postmortem.findMany();
  expect(all).toMatchObject([
    { status: "draft", snapshot: null, publishedAt: null, dueAt: new Date("2026-12-25T23:59:59.999Z"), content: { summary: "Payments failed." } },
  ]);
});

it("TC-11.2-2 publishing with an empty root cause is refused and names the section", async () => {
  const s = await setup();
  await write(s, "summary", "x");
  await write(s, "impactUsers", "x");
  await submitForReview(s.ctx, s.id);
  await expect(publish(s.ctx, s.id)).rejects.toMatchObject({ message: expect.stringContaining("Root cause, Action items"), fields: { rootCause: expect.any(String) } });
  expect((await prisma.postmortem.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("in_review");
});

it("TC-11.3-2 a published document does not change; action items stay live", async () => {
  const s = await setup();
  const record = (summary: string) => recordEvent(s.ctx, { incidentId: s.incident.id, type: "incident.resolved", payload: { summary } });
  await record("first");
  await completeAndSubmit(s);
  await publish(s.ctx, s.id);
  await record("second");
  await prisma.incident.update({ where: { id: s.incident.id }, data: { resolvedAt: new Date("2026-12-17T15:00:00Z") } });
  await prisma.task.updateMany({ data: { status: "done" } });
  const view = await getPostmortem(s.ctx, { id: s.id });
  expect(view?.facts.timeline.map((t) => t.text)).toEqual([expect.stringMatching(/^Resolved.*: first$/)]);
  expect(view?.facts.metrics.ttr).toBe(3_600_000);
  expect(view?.incident.tasks[0]?.status).toBe("done");
  await expect(write(s, "summary", "late edit")).rejects.toThrow(/published/);
  await reopen(s.ctx, s.id);
  expect((await getPostmortem(s.ctx, { id: s.id }))?.facts.timeline).toHaveLength(2);
});

it("TC-11.5-1 review comments can be added and resolved, then it publishes", async () => {
  const s = await setup();
  await completeAndSubmit(s);
  const reviewer = ctxFor(await makeUser(), s.clock.now);
  await addComment(reviewer, { postmortemId: s.id, section: "rootCause", body: "Why no limit?" });
  const comment = await prisma.postmortemComment.findFirstOrThrow();
  await resolveComment(s.ctx, { commentId: comment.id, resolved: true });
  await publish(s.ctx, s.id);
  const pm = await getPostmortem(s.ctx, { id: s.id });
  expect([pm?.status, !!pm?.comments[0]?.resolvedAt]).toEqual(["published", true]);
  const viewer = ctxFor(await makeUser({ role: "VIEWER" }));
  await expect(addComment(viewer, { postmortemId: s.id, section: "summary", body: "x" })).rejects.toMatchObject({ code: "forbidden" });
});

it("TC-11.5-2 a Responder who is not the owner cannot publish or edit; an Admin can publish", async () => {
  const s = await setup();
  const other = ctxFor(await makeUser());
  await completeAndSubmit(s);
  await expect(publish(other, s.id)).rejects.toMatchObject({ code: "forbidden" });
  await expect(updateSection(other, { postmortemId: s.id, section: "summary", text: "y", base: "Payments failed." })).rejects.toMatchObject({ code: "forbidden" });
  await publish(ctxFor(await makeUser({ role: "ADMIN" })), s.id);
});

it("TC-11.N-1 of two simultaneous edits to a section one wins and the other gets the stored text; other sections do not conflict", async () => {
  const s = await setup();
  const results = await Promise.allSettled([write(s, "summary", "A"), write(s, "summary", "B"), write(s, "rootCause", "C")]);
  const lost = results.flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
  expect(lost).toEqual([expect.any(SectionConflictError)]);
  const { content } = await prisma.postmortem.findUniqueOrThrow({ where: { id: s.id } });
  expect(content).toEqual({ summary: (lost[0] as SectionConflictError).current, rootCause: "C" });
});

it("TC-11.1-5 reminds once before the due time and once when overdue, even with two workers", async () => {
  const s = await setup();
  sent.mockClear();
  const run = async (iso: string) => {
    s.clock.set(new Date(iso));
    await Promise.all([remind(s.clock.now), remind(s.clock.now)]);
    return sent.mock.calls.length;
  };
  expect(await run("2026-12-23T12:00:00Z")).toBe(0);
  expect(await run("2026-12-24T00:00:00Z")).toBe(1);
  expect(await run("2026-12-24T12:00:00Z")).toBe(1);
  expect(await run("2026-12-25T00:15:00Z")).toBe(2);
  expect(await run("2026-12-26T00:15:00Z")).toBe(2);
  expect(sent.mock.calls[1]?.[1].payload.title).toContain("overdue");
});

it("TC-11.7-1 the export has every section and action item", async () => {
  const s = await setup();
  await completeAndSubmit(s);
  const view = await getPostmortem(s.ctx, { id: s.id });
  const md = view ? exportMarkdown(view, "UTC") : "";
  for (const x of SECTIONS) expect(md).toContain(`## ${x.title}`);
  expect(md).toContain("- [ ] Add a limit");
});

it("TC-11.1-6 a SEV3 gets one on request once resolved, left out of the KPI", async () => {
  const s = await setup();
  const sev3 = await makeIncident({ severity: "SEV3" });
  await expect(requestPostmortem(s.ctx, sev3.id)).rejects.toMatchObject({ code: "conflict" });
  await prisma.incident.update({ where: { id: sev3.id }, data: { status: "resolved", resolvedAt: new Date() } });
  await requestPostmortem(s.ctx, sev3.id);
  expect((await prisma.postmortem.findUniqueOrThrow({ where: { incidentId: sev3.id } })).required).toBe(false);
});
