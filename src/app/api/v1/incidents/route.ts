import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { requireUser } from "@/server/auth/session";
import { listFilters, listIncidents, PAGE_SIZE, toApi } from "@/server/incidents/queries";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  runApi(async () => {
    const ctx = userCtx(await requireUser());
    const filters = listFilters.parse(Object.fromEntries(new URL(req.url).searchParams));
    const { items, total, page } = await listIncidents(ctx, filters);
    return Response.json({ data: items.map(toApi), page, pageSize: PAGE_SIZE, total });
  });
