import type { Ctx } from "@/lib/ctx";
import { notBuilt } from "@/lib/not-built";

export type NotificationEvent =
  | "page" | "alert.notice" | "incident.role_assigned" | "incident.responder_added" | "incident.suggest_upgrade"
  | "incident.alerts_cleared" | "update.published" | "update.overdue" | "task.assigned" | "postmortem.assigned"
  | "postmortem.due_soon" | "escalation.exhausted" | "delivery.failed";

/** title and link are required for display; extra keys are event specific. "page" needs pageId, severity, service. */
export type NotificationPayload = { title: string; link: string; body?: string; severity?: string; service?: string; pageId?: string };

/** Creates notifications and their delivery jobs in ctx's transaction. Skips inactive users and duplicates. */
export async function notify(_ctx: Ctx, _n: { event: NotificationEvent; recipientIds: string[]; payload: NotificationPayload }): Promise<void> {
  notBuilt("notify");
}
/** IDs of all active Admins. */
export async function adminIds(ctx: Ctx): Promise<string[]> {
  return (await ctx.db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);
}
