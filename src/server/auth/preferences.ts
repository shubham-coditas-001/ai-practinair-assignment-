import type { Channel } from "@prisma/client";
import type { UserCtx } from "@/lib/ctx";
import { ValidationError } from "@/lib/errors";
import type { NotificationEvent } from "@/server/notifications/service";

export type PreferenceChannel = "in_app" | "email";
type EventInfo = { event: NotificationEvent; label: string; channels: PreferenceChannel[]; adminOnly?: boolean };

/** Events and default channels from the MOD-05 spec. Pages are absent because they cannot be turned off. */
export const PREFERENCE_EVENTS: EventInfo[] = [
  { event: "alert.notice", label: "Alert that needs attention but does not page", channels: ["in_app"] },
  { event: "incident.role_assigned", label: "You are given an incident role", channels: ["in_app", "email"] },
  { event: "incident.responder_added", label: "You are added to an incident", channels: ["in_app", "email"] },
  { event: "incident.suggest_upgrade", label: "A severity upgrade is suggested", channels: ["in_app"] },
  { event: "incident.alerts_cleared", label: "All alerts on your incident have cleared", channels: ["in_app"] },
  { event: "update.published", label: "Status update you subscribe to", channels: ["in_app", "email"] },
  { event: "update.overdue", label: "A status update is overdue", channels: ["in_app", "email"] },
  { event: "task.assigned", label: "A task is assigned to you", channels: ["in_app"] },
  { event: "postmortem.assigned", label: "A postmortem is assigned to you", channels: ["in_app", "email"] },
  { event: "postmortem.due_soon", label: "Your postmortem is due soon", channels: ["in_app", "email"] },
  { event: "escalation.exhausted", label: "Nobody answered an escalation", channels: ["in_app", "email"], adminOnly: true },
  { event: "delivery.failed", label: "A page could not be delivered", channels: ["in_app", "email"], adminOnly: true },
];

export type PreferenceRow = { event: string; label: string; channels: Partial<Record<PreferenceChannel, boolean>> };

/** The signed-in user's switches. A missing row means on. */
export async function getPreferences(ctx: UserCtx): Promise<PreferenceRow[]> {
  const rows = await ctx.db.notificationPreference.findMany({ where: { userId: ctx.actor.id } });
  const off = new Set(rows.filter((r) => !r.enabled).map((r) => `${r.eventType}|${r.channel}`));
  return PREFERENCE_EVENTS.filter((e) => !e.adminOnly || ctx.actor.role === "ADMIN").map((e) => ({
    event: e.event,
    label: e.label,
    channels: Object.fromEntries(e.channels.map((c) => [c, !off.has(`${e.event}|${c}`)])),
  }));
}

export async function setPreference(ctx: UserCtx, i: { event: string; channel: Channel; enabled: boolean }) {
  if (i.event === "page") throw new ValidationError("Pages are always delivered and cannot be turned off.");
  const known = PREFERENCE_EVENTS.find((e) => e.event === i.event)?.channels.some((c) => c === i.channel);
  if (!known) throw new ValidationError("This notification cannot be changed.");
  const key = { userId: ctx.actor.id, eventType: i.event, channel: i.channel };
  await ctx.db.notificationPreference.upsert({
    where: { userId_eventType_channel: key },
    create: { ...key, enabled: i.enabled },
    update: { enabled: i.enabled },
  });
}
