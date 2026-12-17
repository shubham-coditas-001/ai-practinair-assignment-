import { inTx, systemCtx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { adminIds, notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";

/** Runs every minute. Sends one reminder per missed due time, even with several workers. */
export async function remind(now: () => Date = () => new Date()) {
  const ctx = systemCtx(now);
  const due = await ctx.db.incident.findMany({
    where: { nextUpdateDueAt: { lte: now() }, status: { not: "resolved" }, deletedAt: null },
    select: { id: true, number: true, title: true, severity: true, nextUpdateDueAt: true, remindedForDueAt: true },
  });
  let failed = 0;
  for (const i of due) {
    const dueAt = i.nextUpdateDueAt!;
    if (i.remindedForDueAt?.getTime() === dueAt.getTime()) continue;
    try {
      await inTx(ctx, async (c) => {
        // The claim: a second worker waits for this row, then matches nothing. A new update or a resolve also wins.
        const { count } = await c.db.incident.updateMany({
          where: {
            id: i.id, nextUpdateDueAt: dueAt, status: { not: "resolved" },
            OR: [{ remindedForDueAt: null }, { remindedForDueAt: { not: dueAt } }],
          },
          data: { remindedForDueAt: dueAt },
        });
        if (!count) return;
        const roles = await c.db.incidentRole.findMany({
          where: { incidentId: i.id, role: { in: ["COMMS", "IC"] }, user: { active: true } },
          select: { role: true, userId: true },
        });
        const owner = roles.find((r) => r.role === "COMMS") ?? roles.find((r) => r.role === "IC");
        await recordEvent(c, { incidentId: i.id, type: "update.overdue", payload: { dueAt: dueAt.toISOString() } });
        await notify(c, {
          event: "update.overdue",
          // With no Comms Lead and no IC, Admins hear about it rather than nobody.
          recipientIds: owner ? [owner.userId] : await adminIds(c),
          payload: {
            title: `Status update overdue for INC-${i.number}`, body: i.title, severity: i.severity,
            link: `/incidents/${i.number}/updates`,
          },
        });
      });
    } catch (err) {
      failed++;
      logger.error({ err, incidentId: i.id }, "update reminder failed");
    }
  }
  if (failed) throw new Error(`${failed} update reminders failed`);
}
