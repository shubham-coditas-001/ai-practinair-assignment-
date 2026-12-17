import type { Channel } from "@prisma/client";
import { type Ctx, inTx, type UserCtx } from "@/lib/ctx";
import { enqueue } from "@/lib/jobs";
import { withSpan } from "@/lib/telemetry";

export type NotificationEvent =
  | "page" | "alert.notice" | "incident.role_assigned" | "incident.responder_added" | "incident.suggest_upgrade"
  | "incident.alerts_cleared" | "update.published" | "update.overdue" | "task.assigned" | "postmortem.assigned"
  | "postmortem.due_soon" | "escalation.exhausted" | "delivery.failed";

/** title and link are required for display; extra keys are event specific. "page" needs pageId, severity, service. */
export type NotificationPayload = { title: string; link: string; body?: string; severity?: string; service?: string; pageId?: string };

const CHANNELS: Record<NotificationEvent, Channel[]> = {
  page: ["in_app", "email", "sms"],
  "alert.notice": ["in_app"],
  "incident.role_assigned": ["in_app", "email"],
  "incident.responder_added": ["in_app", "email"],
  "incident.suggest_upgrade": ["in_app"],
  "incident.alerts_cleared": ["in_app"],
  "update.published": ["in_app", "email"],
  "update.overdue": ["in_app", "email"],
  "task.assigned": ["in_app"],
  "postmortem.assigned": ["in_app", "email"],
  "postmortem.due_soon": ["in_app", "email"],
  "escalation.exhausted": ["in_app", "email"],
  "delivery.failed": ["in_app", "email"],
};
export const MAX_ATTEMPTS = 5;

/** Creates notifications and their delivery jobs in ctx's transaction. Skips inactive users and duplicates. */
export async function notify(ctx: Ctx, n: { event: NotificationEvent; recipientIds: string[]; payload: NotificationPayload }): Promise<void> {
  if (!n.recipientIds.length) return;
  await withSpan("notifications.notify", { event: n.event, recipients: n.recipientIds.length }, () =>
    inTx(ctx, async (c) => {
      const users = await c.db.user.findMany({
        where: { id: { in: [...new Set(n.recipientIds)] }, active: true },
        select: { id: true, phone: true, preferences: { where: { eventType: n.event, enabled: false } } },
      });
      for (const u of users) {
        // Pages ignore preferences: losing one is worse than an unwanted email.
        const channels = CHANNELS[n.event].filter(
          (ch) => (ch !== "sms" || u.phone) && (n.event === "page" || !u.preferences.some((p) => p.channel === ch)),
        );
        if (!channels.length) continue;
        const row = await c.db.notification.create({
          data: {
            userId: u.id, type: n.event, payload: n.payload, createdAt: c.now(),
            deliveries: { create: channels.map((channel) => (channel === "in_app" ? { channel, status: "sent", sentAt: c.now() } : { channel })) },
          },
          include: { deliveries: true },
        });
        for (const d of row.deliveries)
          if (d.channel !== "in_app")
            // The handler stops at MAX_ATTEMPTS. The higher limit leaves room for worker crashes, which are not counted there.
            await enqueue(c, "notification.deliver", { deliveryId: d.id }, { retryLimit: 10, retryDelay: n.event === "page" ? 5 : 30, retryBackoff: true });
      }
    }),
  );
}

/** IDs of all active Admins. */
export async function adminIds(ctx: Ctx): Promise<string[]> {
  return (await ctx.db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);
}

export type BellItem = NotificationPayload & { id: string; type: string; createdAt: string; read: boolean; needsAck: boolean };
const inApp = { deliveries: { some: { channel: "in_app" as const } } };

/** The signed-in user's latest notifications. Unanswered pages come first. */
export async function listBell(ctx: UserCtx): Promise<{ unread: number; items: BellItem[] }> {
  const where = { userId: ctx.actor.id, ...inApp };
  const active = await ctx.db.page.findMany({ where: { userId: ctx.actor.id, status: "sent" }, select: { id: true } });
  const [unread, recent, pinned] = await Promise.all([
    ctx.db.notification.count({ where: { ...where, readAt: null } }),
    ctx.db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 30 }),
    active.length
      ? ctx.db.notification.findMany({ where: { ...where, type: "page", OR: active.map((p) => ({ payload: { path: ["pageId"], equals: p.id } })) }, orderBy: { createdAt: "desc" } })
      : [],
  ]);
  const pinnedIds = new Set(pinned.map((p) => p.id));
  const items = [...pinned, ...recent.filter((r) => !pinnedIds.has(r.id))].map((r) => ({
    ...(r.payload as NotificationPayload), id: r.id, type: r.type, createdAt: r.createdAt.toISOString(), read: !!r.readAt, needsAck: pinnedIds.has(r.id),
  }));
  return { unread, items };
}

/** Marks one item, or all of them when id is omitted. Only ever touches the actor's own rows. */
export async function markRead(ctx: UserCtx, id?: string): Promise<number> {
  return (await ctx.db.notification.updateMany({ where: { userId: ctx.actor.id, readAt: null, ...(id && { id }) }, data: { readAt: ctx.now() } })).count;
}
