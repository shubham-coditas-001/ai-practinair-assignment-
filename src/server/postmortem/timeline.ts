import type { Ctx } from "@/lib/ctx";
import { describeEvent } from "@/server/timeline/describe";
import type { EventType } from "@/server/timeline/events";

export type TimelineLine = { at: string; text: string; highlighted: boolean };

const KEY_TYPES: EventType[] = [
  "incident.declared", "incident.status_changed", "incident.severity_changed", "incident.mitigated", "incident.resolved",
  "incident.reopened", "alert.linked", "page.sent", "page.acknowledged", "page.exhausted", "decision.logged",
];

/** Key events plus anything the team highlighted, oldest first. */
export async function keyEvents(ctx: Ctx, incidentId: string): Promise<TimelineLine[]> {
  const rows = await ctx.db.timelineEvent.findMany({
    where: { incidentId, OR: [{ highlighted: true }, { type: { in: KEY_TYPES } }] },
    orderBy: [{ occurredAt: "asc" }, { seq: "asc" }],
    select: { type: true, payload: true, occurredAt: true, highlighted: true, actor: { select: { name: true } } },
  });
  return rows.map((r) => ({ at: r.occurredAt.toISOString(), text: describeEvent(r.type, r.payload, r.actor?.name ?? null), highlighted: r.highlighted }));
}
