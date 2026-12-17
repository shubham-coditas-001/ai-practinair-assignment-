import { createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, type APIRequestContext, type Browser } from "@playwright/test";

export const db = new PrismaClient();
export const apiKey = createHmac("sha256", process.env.AUTH_SECRET!).update("simulator").digest("hex");

export async function signedIn(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(process.env.SEED_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/login/);
  return page;
}

export const send = (request: APIRequestContext, path: string, data: object, key = apiKey) =>
  request.post(`/api/v1/${path}`, { data, headers: { "X-API-Key": key } });

/** Closes whatever earlier runs left open, so correlation starts clean. */
export async function quiet() {
  const now = new Date();
  await db.page.updateMany({ where: { status: "sent" }, data: { status: "cancelled" } });
  await db.alert.updateMany({ where: { status: { not: "resolved" } }, data: { status: "resolved", resolvedAt: now } });
  await db.incident.updateMany({ where: { status: { not: "resolved" } }, data: { status: "resolved", resolvedAt: now } });
}
