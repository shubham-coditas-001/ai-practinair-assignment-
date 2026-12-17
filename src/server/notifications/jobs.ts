import { inTx, systemCtx } from "@/lib/ctx";
import { logger } from "@/lib/logger";
import { renderEmail } from "./email";
import { providerFor } from "./providers";
import { adminIds, MAX_ATTEMPTS, notify, type NotificationPayload } from "./service";

const SEND_TIMEOUT_MS = 12_000;

async function withTimeout<T>(p: Promise<T>): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, reject) => (t = setTimeout(() => reject(new Error("Provider timed out")), SEND_TIMEOUT_MS)))]);
  } finally {
    clearTimeout(t);
  }
}
/** Provider errors can quote the recipient; those must not be stored. */
const safeError = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/\S+@\S+/g, "[address]").replace(/\+?\d[\d\s-]{7,}/g, "[number]").slice(0, 300);

/**
 * Sends one delivery. The row lock makes parallel runs of the same job send once. Throws after a failed
 * attempt, once it is recorded, so the queue retries; the fifth failure is final.
 */
export async function deliver(d: { deliveryId: string }, now: () => Date = () => new Date()) {
  const retry = await inTx(systemCtx(now), async (c): Promise<Error | null> => {
    const locked = await c.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM notification_deliveries WHERE id = ${d.deliveryId}::uuid AND status = 'pending' FOR UPDATE SKIP LOCKED`;
    if (!locked.length) return null;
    const row = await c.db.notificationDelivery.findUniqueOrThrow({ where: { id: d.deliveryId }, include: { notification: { include: { user: true } } } });
    const { user, type } = row.notification;
    const payload = row.notification.payload as NotificationPayload;
    const to = row.channel === "email" ? user.email : user.phone;
    if (!user.active || !to) {
      await c.db.notificationDelivery.update({ where: { id: row.id }, data: { status: "failed", error: user.active ? "No address" : "User is deactivated" } });
      return null;
    }
    const attempts = row.attempts + 1;
    let providerId: string;
    try {
      ({ providerId } = await withTimeout(providerFor(row.channel).send({ id: row.id, to, ...renderEmail(type, payload, c.now()) })));
    } catch (e) {
      const error = safeError(e);
      const final = attempts >= MAX_ATTEMPTS;
      await c.db.notificationDelivery.update({ where: { id: row.id }, data: { attempts, error, status: final ? "failed" : "pending" } });
      logger.warn({ deliveryId: row.id, channel: row.channel, attempts, final }, "delivery failed");
      if (!final) return new Error(error);
      if (type === "page")
        await notify(c, {
          event: "delivery.failed", recipientIds: await adminIds(c),
          payload: { title: `Page not delivered by ${row.channel}: ${payload.title}`, link: payload.link, severity: payload.severity, service: payload.service, body: "Escalation continues." },
        });
      return null;
    }
    await c.db.notificationDelivery.update({ where: { id: row.id }, data: { status: "sent", attempts, providerId, sentAt: c.now(), error: null } });
    return null;
  });
  if (retry) throw retry;
}
