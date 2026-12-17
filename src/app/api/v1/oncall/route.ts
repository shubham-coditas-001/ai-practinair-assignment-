import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { id } from "@/lib/schemas";
import { requireUser } from "@/server/auth/session";
import { getOnCall } from "@/server/oncall/service";

export const GET = (req: Request) =>
  runApi(async () => {
    const ctx = userCtx(await requireUser());
    const teamId = id.parse(new URL(req.url).searchParams.get("team"));
    const team = await ctx.db.team.findUnique({ where: { id: teamId }, select: { id: true, name: true } });
    if (!team) throw new NotFoundError("This team does not exist.");
    const onCall = await getOnCall(ctx, teamId, ctx.now());
    return Response.json({ team, user: onCall && { id: onCall.user.id, name: onCall.user.name }, until: onCall?.until ?? null });
  });
