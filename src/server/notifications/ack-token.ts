import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

const TTL_MS = 24 * 60 * 60 * 1000;
const sign = (data: string) => createHmac("sha256", env().ACK_TOKEN_SECRET).update(`ack:${data}`).digest("base64url");

/** "<pageId>.<expiry ms>.<signature>" — bound to one page for 24 hours (D-11). */
export function createAckToken(pageId: string, now: Date): string {
  const data = `${pageId}.${now.getTime() + TTL_MS}`;
  return `${data}.${sign(data)}`;
}

export function verifyAckToken(token: string, now: Date): { ok: true; pageId: string } | { ok: false; reason: "invalid" | "expired" } {
  const [pageId, exp, sig, ...rest] = token.split(".");
  if (!pageId || !exp || !sig || rest.length) return { ok: false, reason: "invalid" };
  const [given, expected] = [Buffer.from(sig), Buffer.from(sign(`${pageId}.${exp}`))];
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "invalid" };
  return Number(exp) > now.getTime() ? { ok: true, pageId } : { ok: false, reason: "expired" };
}
