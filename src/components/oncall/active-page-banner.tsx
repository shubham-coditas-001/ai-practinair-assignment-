import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { listBell } from "@/server/notifications/service";
import { listActivePages } from "@/server/oncall/service";
import { PageBannerClient } from "./page-banner-client";

/** Owned by MOD-03. Shows the signed-in user's unanswered pages above every page. */
export async function ActivePageBanner() {
  const ctx = userCtx(await requirePageUser());
  const [bell, pages] = await Promise.all([listBell(ctx), listActivePages(ctx)]);
  return <PageBannerClient initial={{ ...bell, pages }} />;
}
