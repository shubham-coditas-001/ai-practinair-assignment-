import { z } from "zod";
import { runApi } from "@/lib/api";
import { systemCtx, userCtx } from "@/lib/ctx";
import { NotFoundError, UnauthorizedError } from "@/lib/errors";
import { id } from "@/lib/schemas";
import { requireUser } from "@/server/auth/session";
import { verifyAckToken } from "@/server/notifications/ack-token";
import { ackPage } from "@/server/oncall/service";

const body = z.object({ token: z.string().optional() });

/** Accepts the signed token from an email, or a session. Repeats return the first acknowledgement. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  runApi(async () => {
    const pageId = id.parse((await params).id);
    const { token } = body.parse(await req.json().catch(() => ({})));
    const system = systemCtx();
    let page;
    if (token !== undefined) {
      const t = verifyAckToken(token, system.now());
      if (!t.ok || t.pageId !== pageId) throw new UnauthorizedError(!t.ok && t.reason === "expired" ? "This link has expired. Sign in to respond." : "This link is not valid. Sign in to respond.");
      const target = await system.db.page.findUnique({ where: { id: pageId }, select: { userId: true } });
      if (!target) throw new NotFoundError("This page does not exist.");
      page = await ackPage(system, { pageId, byUserId: target.userId });
    } else {
      const actor = await requireUser();
      page = await ackPage(userCtx(actor), { pageId, byUserId: actor.id });
    }
    const by = page.ackedById && (await system.db.user.findUnique({ where: { id: page.ackedById }, select: { id: true, name: true } }));
    return Response.json({ id: pageId, status: page.status, acknowledgedBy: by || null, acknowledgedAt: page.ackedAt });
  });
