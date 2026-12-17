import { systemCtx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { escalatePage } from "./service";

/** Runs at the page's deadline. Safe to run early, late or twice. */
export async function escalate(d: { pageId: string }, now: () => Date = () => new Date()) {
  await escalatePage(systemCtx(now), { pageId: d.pageId, reason: "timeout" });
}

/** Safety net for lost jobs: escalates every overdue page. One failure does not stop the others. */
export async function sweep(now: () => Date = () => new Date()) {
  const ctx = systemCtx(now);
  const overdue = await ctx.db.page.findMany({ where: { status: "sent", escalateAt: { lte: now() } }, select: { id: true }, orderBy: { escalateAt: "asc" }, take: 200 });
  let failed = 0;
  for (const { id } of overdue)
    await escalatePage(ctx, { pageId: id, reason: "timeout" }).catch((err) => {
      failed++;
      logger.error({ err, pageId: id }, "sweep could not escalate page");
    });
  if (failed) throw new Error(`${failed} of ${overdue.length} overdue pages could not be escalated`);
}
