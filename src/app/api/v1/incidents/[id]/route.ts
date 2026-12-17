import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { requireUser } from "@/server/auth/session";
import { getIncident, toApi } from "@/server/incidents/queries";

export const dynamic = "force-dynamic";

/** Accepts the id or the incident number. */
export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) =>
  runApi(async () => {
    const ctx = userCtx(await requireUser());
    return Response.json({ data: toApi(await getIncident(ctx, (await params).id)) });
  });
