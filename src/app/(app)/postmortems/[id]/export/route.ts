import { z } from "zod";
import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { requireUser } from "@/server/auth/session";
import { exportMarkdown } from "@/server/postmortem/markdown";
import { getPostmortem } from "@/server/postmortem/service";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return runApi(async () => {
    const user = await requireUser();
    const { id } = await params;
    const pm = z.uuid().safeParse(id).success ? await getPostmortem(userCtx(user), { id }) : null;
    if (!pm) throw new NotFoundError("Postmortem not found.");
    return new Response(exportMarkdown(pm, user.timezone), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="postmortem-INC-${pm.incident.number}.md"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
