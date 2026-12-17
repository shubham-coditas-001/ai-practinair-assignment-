import { beforeEach, expect, it } from "vitest";
import { inTx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { enqueue } from "@/lib/jobs";
import { recordAudit } from "@/server/audit/service";
import { recordEvent } from "@/server/timeline/service";
import { ctxFor, jobsIn, makeIncident, makeUser, resetDb } from "@/test/helpers";

beforeEach(resetDb);

it("a rollback removes the timeline entry, audit entry and job together", async () => {
  const ctx = ctxFor(await makeUser({ role: "ADMIN" }));
  const incident = await makeIncident();
  const work = (fail: boolean) =>
    inTx(ctx, async (c) => {
      await recordEvent(c, { incidentId: incident.id, type: "note.added", payload: { text: "x" } });
      await recordAudit(c, { action: "x.update", entityType: "x", entityId: "1", entityName: "x", before: { a: 1, passwordHash: "p" }, after: { a: 2, passwordHash: "q" } });
      await enqueue(c, "page.escalate", { pageId: "p" }, { startAfter: new Date(Date.now() + 60_000) });
      if (fail) throw new Error("boom");
    });
  await expect(work(true)).rejects.toThrow("boom");
  expect([await prisma.timelineEvent.count(), await prisma.auditLog.count(), (await jobsIn("page.escalate")).length]).toEqual([0, 0, 0]);
  await work(false);
  expect([await prisma.timelineEvent.count(), (await jobsIn("page.escalate")).length]).toEqual([1, 1]);
  expect((await prisma.auditLog.findFirstOrThrow()).after).toEqual({ a: 2 });
  await expect(prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);
  await expect(prisma.timelineEvent.deleteMany()).rejects.toThrow(/append-only/);
});
