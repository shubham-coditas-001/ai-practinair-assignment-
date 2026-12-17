import type { User } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inTx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";
import { ctxFor, fakeClock, makeIncident, makeUser, resetDb } from "@/test/helpers";
import { convertToFollowUps, createTask, deleteTask, getFollowUpStats, listMyTasks, logDecision, setTaskStatus, updateTask } from "./service";

vi.mock("@/server/notifications/service", () => ({ notify: vi.fn() }));
vi.mock("@/server/timeline/service", async (original) => {
  const m = await original<typeof import("@/server/timeline/service")>();
  return { ...m, recordEvent: vi.fn(m.recordEvent) };
});

const DUE = new Date("2026-12-24T10:00:00Z");
const clock = fakeClock();
let asha: User, ben: User, viewer: User, incidentId: string;
const ctx = (u = asha) => ctxFor(u, clock.now);
const events = () => prisma.timelineEvent.findMany({ orderBy: { seq: "asc" } });
beforeEach(async () => {
  await resetDb();
  vi.clearAllMocks();
  [asha, ben, viewer] = await Promise.all([makeUser({ name: "Asha" }), makeUser({ name: "Ben" }), makeUser({ role: "VIEWER" })]);
  incidentId = (await makeIncident()).id;
});

describe("tasks", () => {
  it("TC-8.1-2 the creator owns a task without an owner, and the owner cannot be cleared", async () => {
    const t = await createTask(ctx(), { incidentId, title: "Roll back" });
    expect(t).toMatchObject({ ownerId: asha.id, status: "todo" });
    await expect(updateTask(ctx(), { taskId: t.id, ownerId: "" })).rejects.toMatchObject({ code: "invalid_payload" });
  });

  it("TC-8.1-3 assigning to a Viewer or a deactivated user is refused", async () => {
    const gone = await makeUser({ active: false });
    const t = await createTask(ctx(), { incidentId, title: "x" });
    for (const ownerId of [viewer.id, gone.id]) {
      await expect(createTask(ctx(), { incidentId, title: "y", ownerId })).rejects.toMatchObject({ code: "invalid_payload" });
      await expect(updateTask(ctx(), { taskId: t.id, ownerId })).rejects.toMatchObject({ code: "invalid_payload" });
    }
    expect(await prisma.task.count()).toBe(1);
  });

  it("TC-8.1-4 a Viewer cannot create or change tasks or decisions", async () => {
    const t = await createTask(ctx(), { incidentId, title: "x" });
    const v = ctx(viewer);
    for (const call of [
      () => createTask(v, { incidentId, title: "y" }),
      () => updateTask(v, { taskId: t.id, title: "z" }),
      () => setTaskStatus(v, { taskId: t.id, status: "done" }),
      () => deleteTask(v, { taskId: t.id }),
      () => convertToFollowUps(v, { incidentId, taskIds: [t.id], dueAt: DUE }),
      () => logDecision(v, { incidentId, decision: "a", rationale: "b" }),
    ])
      await expect(call()).rejects.toMatchObject({ code: "forbidden" });
  });

  it("TC-8.2-1 create, reassign and complete write three entries with the right actors, and notify only the new owner", async () => {
    const t = await createTask(ctx(), { incidentId, title: "Roll back" });
    expect(notify).not.toHaveBeenCalled();
    await updateTask(ctx(), { taskId: t.id, ownerId: ben.id });
    expect(notify).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: "task.assigned", recipientIds: [ben.id] }));
    await setTaskStatus(ctx(ben), { taskId: t.id, status: "done" });
    expect((await events()).map((e) => [e.type, e.actorId])).toEqual([["task.created", asha.id], ["task.assigned", asha.id], ["task.status_changed", ben.id]]);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t.id } })).completedAt).toEqual(clock.now());
  });

  it("TC-8.2-1 completing twice at once writes one entry", async () => {
    const t = await createTask(ctx(), { incidentId, title: "x" });
    await Promise.all([ctx(), ctx(ben)].map((c) => setTaskStatus(c, { taskId: t.id, status: "done" })));
    expect((await events()).filter((e) => e.type === "task.status_changed")).toHaveLength(1);
  });

  it("TC-8.2-2 a failed timeline write rolls the task change back", async () => {
    const t = await createTask(ctx(), { incidentId, title: "x" });
    vi.mocked(recordEvent).mockRejectedValueOnce(new Error("boom"));
    await expect(setTaskStatus(ctx(), { taskId: t.id, status: "done" })).rejects.toThrow("boom");
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t.id } })).status).toBe("todo");
  });

  it("TC-8.4-2 a follow-up without a due date is refused, and its date cannot be cleared", async () => {
    await expect(createTask(ctx(), { incidentId, title: "x", isFollowUp: true })).rejects.toMatchObject({ fields: { dueAt: expect.any(String) } });
    const t = await createTask(ctx(), { incidentId, title: "x", isFollowUp: true, dueAt: DUE });
    await expect(updateTask(ctx(), { taskId: t.id, dueAt: null })).rejects.toMatchObject({ code: "invalid_payload" });
  });

  it("TC-8.4-3 converts open tasks, skips finished ones, and joins the caller's transaction", async () => {
    const ids: string[] = [];
    for (const title of ["a", "b", "c"]) ids.push((await createTask(ctx(), { incidentId, title })).id);
    await setTaskStatus(ctx(), { taskId: ids[2]!, status: "done" });
    const resolve = inTx(ctx(), async (c) => {
      await convertToFollowUps(c, { incidentId, taskIds: ids, dueAt: DUE });
      throw new Error("stop");
    });
    await expect(resolve).rejects.toThrow("stop");
    expect(await prisma.task.count({ where: { isFollowUp: true } })).toBe(0);
    await convertToFollowUps(ctx(), { incidentId, taskIds: ids, dueAt: DUE });
    const rows = await prisma.task.findMany({ where: { isFollowUp: true, dueAt: DUE } });
    expect(rows.map((r) => r.title).sort()).toEqual(["a", "b"]);
    const other = await makeIncident();
    await expect(convertToFollowUps(ctx(), { incidentId: other.id, taskIds: ids, dueAt: DUE })).rejects.toMatchObject({ code: "invalid_payload" });
  });

  it("TC-8.5-1 My tasks lists only my open tasks, overdue first", async () => {
    await createTask(ctx(), { incidentId, title: "no date" });
    await createTask(ctx(), { incidentId, title: "later", dueAt: DUE });
    await createTask(ctx(), { incidentId, title: "overdue", dueAt: new Date("2026-12-01") });
    await createTask(ctx(), { incidentId, title: "Ben's", ownerId: ben.id });
    const gone = await createTask(ctx(), { incidentId, title: "deleted" });
    await deleteTask(ctx(), { taskId: gone.id });
    const done = await createTask(ctx(), { incidentId, title: "done" });
    await setTaskStatus(ctx(), { taskId: done.id, status: "done" });
    expect((await listMyTasks(ctx(), asha.id)).map((t) => t.title)).toEqual(["overdue", "later", "no date"]);
  });

  it("FR-8.4 follow-up stats count on-time and overdue work", async () => {
    const make = (dueAt: string) => createTask(ctx(), { incidentId, title: "x", isFollowUp: true, dueAt: new Date(dueAt) });
    for (const t of [await make("2026-12-18"), await make("2026-12-10")]) await setTaskStatus(ctx(), { taskId: t.id, status: "done" });
    await make("2026-12-11");
    expect(await getFollowUpStats(ctx(), { from: new Date("2026-12-01"), to: new Date("2027-01-01") })).toEqual({ total: 3, done: 2, onTime: 1, overdue: 1 });
  });
});

describe("decisions", () => {
  it("TC-8.3-2 a replacement links to the original, which can be replaced only once", async () => {
    const first = await logDecision(ctx(), { incidentId, decision: "Fail over", rationale: "DB is down" });
    const again = () => logDecision(ctx(ben), { incidentId, decision: "Roll back", rationale: "Safer", supersedesId: first.id });
    const results = await Promise.allSettled([again(), again()]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
    expect(await prisma.decision.findFirst({ where: { supersedesId: first.id } })).toMatchObject({ madeById: ben.id });
    expect(await prisma.decision.findUnique({ where: { id: first.id } })).toMatchObject({ decision: "Fail over" });
    expect((await events()).filter((e) => e.type === "decision.logged")).toHaveLength(2);
  });

  it("TC-8.3-1 both the decision and its reason are required", async () => {
    await expect(logDecision(ctx(), { incidentId, decision: "x", rationale: " " })).rejects.toMatchObject({ fields: { rationale: expect.any(String) } });
  });
});
