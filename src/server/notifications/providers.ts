import { randomUUID } from "node:crypto";
import type { Channel } from "@prisma/client";
import nodemailer from "nodemailer";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export type Message = {
  /** Delivery id, used to avoid duplicates where the provider supports it. */
  id: string;
  to: string;
  subject: string;
  text: string;
  html: string;
};
export interface ChannelProvider {
  channel: Channel;
  send(message: Message): Promise<{ providerId: string }>;
}

const smtp: ChannelProvider = {
  channel: "email",
  async send(m) {
    const e = env();
    const transport = nodemailer.createTransport({
      host: e.SMTP_HOST, port: e.SMTP_PORT ?? 587, secure: e.SMTP_PORT === 465,
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 8000,
    });
    try {
      const r = await transport.sendMail({ from: e.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html, messageId: `<${m.id}@incidenthub>` });
      return { providerId: r.messageId };
    } finally {
      transport.close();
    }
  },
};

const resend: ChannelProvider = {
  channel: "email",
  async send(m) {
    const e = env();
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": m.id },
      body: JSON.stringify({ from: e.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(10_000),
    });
    // The response body may echo the address, so only the status is kept.
    if (!res.ok) throw new Error(`Resend responded ${res.status}`);
    return { providerId: ((await res.json()) as { id: string }).id };
  },
};

/** Records that something would have been sent. Never logs the recipient or the text. */
const simulated = (channel: Channel): ChannelProvider => ({
  channel,
  async send(m) {
    const providerId = `simulated-${randomUUID()}`;
    logger.info({ deliveryId: m.id, channel, providerId }, "simulated send");
    return { providerId };
  },
});

export function providerFor(channel: Channel): ChannelProvider {
  if (channel !== "email") return simulated(channel);
  return { smtp, resend, log: simulated("email") }[env().EMAIL_PROVIDER];
}
