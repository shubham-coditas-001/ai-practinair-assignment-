import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { listBell } from "@/server/notifications/service";
import { BellClient } from "./bell-client";

/** Owned by MOD-05. Rendered in the top bar. */
export async function NotificationBell() {
  const user = await requirePageUser();
  return <BellClient initial={{ ...(await listBell(userCtx(user))), pages: [] }} timeZone={user.timezone} />;
}
