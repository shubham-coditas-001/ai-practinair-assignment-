import type { Ctx } from "@/lib/ctx";
import { emitHint } from "@/lib/realtime";
import { EVENTS, type EventPayload, type EventType } from "./events";

/**
 * Writes history. Must run in the same transaction as the change it describes (use inTx).
 * Repeats of one alert update its single "alert.linked" entry instead of adding more.
 */
export async function recordEvent<T extends EventType>(
  ctx: Ctx,
  e: { incidentId: string; type: T; payload: EventPayload<T>; occurredAt?: Date },
) {
  const payload = EVENTS[e.type].parse(e.payload);
  if (e.type === "alert.linked") {
    const existing = await ctx.db.timelineEvent.findFirst({
      where: { incidentId: e.incidentId, type: e.type, payload: { path: ["alertId"], equals: (payload as { alertId: string }).alertId } },
    });
    if (existing) {
      await ctx.db.timelineEvent.update({ where: { id: existing.id }, data: { payload } });
      await emitHint(ctx.db, { incidentId: e.incidentId, type: e.type });
      return existing.id;
    }
  }
  const row = await ctx.db.timelineEvent.create({
    data: { incidentId: e.incidentId, type: e.type, actorId: ctx.actor?.id, payload, occurredAt: e.occurredAt ?? ctx.now() },
  });
  await emitHint(ctx.db, { incidentId: e.incidentId, type: e.type });
  return row.id;
}
