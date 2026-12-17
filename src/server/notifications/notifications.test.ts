import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { ctxFor, jobsIn, makeUser, resetDb } from "@/test/helpers";
import { createAckToken, verifyAckToken } from "./ack-token";
import { deliver } from "./jobs";
import { listBell, markRead, notify } from "./service";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail, close: () => {} }) } }));
beforeEach(async () => {
  await resetDb();
  sendMail.mockReset().mockResolvedValue({ messageId: "m1" });
  process.env.EMAIL_PROVIDER = "smtp";
});
afterEach(() => void (process.env.EMAIL_PROVIDER = "log"));

const payload = { title: "5xx <b>rate</b>", link: "/incidents/1", severity: "SEV1", service: "payments-api", pageId: "0b9f4a52-6a0e-4b0e-9d0e-3f1f1c1d2e3f" };
async function emailOf(event: "page" | "update.published", userId: string) {
  await notify(systemCtx(), { event, recipientIds: [userId, userId], payload });
  return prisma.notificationDelivery.findFirst({ where: { channel: "email", notification: { type: event, userId } } });
}

it("TC-5.2-1 and TC-5.2-4 a page sends exactly one email with severity, service, title and ack link", async () => {
  const d = (await emailOf("page", (await makeUser()).id))!;
  expect(await jobsIn("notification.deliver")).toHaveLength(1);
  await Promise.all([deliver({ deliveryId: d.id }), deliver({ deliveryId: d.id })]);
  await deliver({ deliveryId: d.id });
  expect(sendMail).toHaveBeenCalledTimes(1);
  const m = sendMail.mock.calls[0][0];
  expect(m.subject).toBe("[SEV1] payments-api: 5xx <b>rate</b>");
  expect(m.html).not.toContain("<b>rate");
  expect(verifyAckToken(/\/ack\/(\S+)/.exec(m.text)![1], new Date())).toEqual({ ok: true, pageId: payload.pageId });
});

it("TC-5.2-2 two failures then success: delivered once with 3 attempts", async () => {
  const d = (await emailOf("page", (await makeUser()).id))!;
  sendMail.mockRejectedValueOnce(new Error("550 bob@example.com")).mockRejectedValueOnce(new Error("down"));
  await expect(deliver({ deliveryId: d.id })).rejects.toThrow("550 [address]");
  await expect(deliver({ deliveryId: d.id })).rejects.toThrow("down");
  await deliver({ deliveryId: d.id });
  expect(await prisma.notificationDelivery.findUnique({ where: { id: d.id } })).toMatchObject({ status: "sent", attempts: 3, error: null });
});

it("TC-5.2-3 the fifth failure of a page is final and tells Admins", async () => {
  const admin = await makeUser({ role: "ADMIN" });
  const d = (await emailOf("page", (await makeUser()).id))!;
  sendMail.mockRejectedValue(new Error("down"));
  for (let i = 0; i < 4; i++) await expect(deliver({ deliveryId: d.id })).rejects.toThrow("down");
  await deliver({ deliveryId: d.id });
  await deliver({ deliveryId: d.id });
  expect(await prisma.notificationDelivery.findUnique({ where: { id: d.id } })).toMatchObject({ status: "failed", attempts: 5 });
  expect(await prisma.notification.findMany({ where: { type: "delivery.failed" } })).toMatchObject([{ userId: admin.id }]);
});

it("TC-5.2-5 turning email off stops updates but not pages; inactive users get nothing", async () => {
  const u = await makeUser();
  await prisma.notificationPreference.createMany({ data: ["page", "update.published"].map((eventType) => ({ userId: u.id, eventType, channel: "email" as const, enabled: false })) });
  expect(await emailOf("update.published", u.id)).toBeNull();
  expect(await emailOf("page", u.id)).not.toBeNull();
  const gone = await makeUser({ active: false });
  await emailOf("page", gone.id);
  expect(await prisma.notification.count({ where: { userId: gone.id } })).toBe(0);
});

it("TC-5.3-1 simulated SMS records a delivery and logs no phone number", async () => {
  const log = vi.spyOn(logger, "info");
  await emailOf("page", (await makeUser({ phone: "+15550001111" })).id);
  const d = await prisma.notificationDelivery.findFirstOrThrow({ where: { channel: "sms" } });
  await deliver({ deliveryId: d.id });
  expect(await prisma.notificationDelivery.findUnique({ where: { id: d.id } })).toMatchObject({ status: "sent" });
  expect(log).toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain("5550001111");
});

it("TC-5.1-3 a user cannot read or mark another user's notifications", async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  await emailOf("page", a.id);
  const n = await prisma.notification.findFirstOrThrow();
  expect(await markRead(ctxFor(b), n.id)).toBe(0);
  expect(await listBell(ctxFor(b))).toEqual({ unread: 0, items: [] });
  expect((await listBell(ctxFor(a))).unread).toBe(1);
  expect(await markRead(ctxFor(a))).toBe(1);
});

it("TC-5.4-3 altered, expired and other-page tokens are refused", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const t = createAckToken(payload.pageId, now);
  const [, exp, sig] = t.split(".");
  expect(verifyAckToken(t, new Date(+now + 86_399_000)).ok).toBe(true);
  expect(verifyAckToken(t, new Date(+now + 86_400_000))).toEqual({ ok: false, reason: "expired" });
  for (const bad of [`other.${exp}.${sig}`, `${payload.pageId}.${+exp + 1}.${sig}`, `${t}x`, "", "a.b", `${t}.x`])
    expect(verifyAckToken(bad, now)).toEqual({ ok: false, reason: "invalid" });
});
