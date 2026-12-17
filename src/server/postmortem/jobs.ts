import { inTx, systemCtx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { notify } from "@/server/notifications/service";
import { addWorkingDays } from "./due";
import { tabLink } from "./service";

/** Four days covers the longest gap between a due time and one working day before it. */
const LOOKAHEAD_MS = 4 * 86_400_000;

/** Reminds owners one working day before the due time and once when overdue. Repeat runs send nothing new. */
export async function remind(now: () => Date = () => new Date()) {
  const ctx = systemCtx(now);
  const at = now();
  const rows = await ctx.db.postmortem.findMany({
    where: {
      status: { not: "published" }, publishedAt: null, overdueSentAt: null,
      dueAt: { lte: new Date(at.getTime() + LOOKAHEAD_MS) },
      incident: { deletedAt: null, mergedIntoId: null, status: "resolved" },
    },
    include: { owner: { select: { timezone: true } }, incident: { select: { number: true, title: true, severity: true } } },
  });
  for (const pm of rows) {
    const overdue = pm.dueAt <= at;
    if (!overdue && (pm.dueSoonSentAt || addWorkingDays(pm.dueAt, -1, pm.owner.timezone) > at)) continue;
    try {
      await inTx(ctx, async (c) => {
        // The conditional write claims the reminder, so two workers cannot both send it.
        const claim = await c.db.postmortem.updateMany({
          where: { id: pm.id, dueAt: pm.dueAt, status: { not: "published" }, ...(overdue ? { overdueSentAt: null } : { dueSoonSentAt: null }) },
          data: overdue ? { overdueSentAt: at } : { dueSoonSentAt: at },
        });
        if (!claim.count) return;
        await notify(c, {
          event: "postmortem.due_soon",
          recipientIds: [pm.ownerId],
          payload: {
            title: `Postmortem for INC-${pm.incident.number} is ${overdue ? "overdue" : "due within one working day"}`,
            body: pm.incident.title, link: tabLink(pm.incident.number), severity: pm.incident.severity,
          },
        });
      });
    } catch (err) {
      logger.error({ err, postmortemId: pm.id }, "postmortem reminder failed");
    }
  }
}
