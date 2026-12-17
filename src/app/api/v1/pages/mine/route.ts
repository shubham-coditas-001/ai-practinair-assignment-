import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { requireUser } from "@/server/auth/session";
import { listBell } from "@/server/notifications/service";
import { listActivePages } from "@/server/oncall/service";

export const dynamic = "force-dynamic";

/** Polled by the bell and the page banner: the signed-in user's notifications and unanswered pages. */
export const GET = () =>
  runApi(async () => {
    const ctx = userCtx(await requireUser());
    const [bell, pages] = await Promise.all([listBell(ctx), listActivePages(ctx)]);
    return Response.json({ ...bell, pages }, { headers: { "Cache-Control": "no-store" } });
  });
