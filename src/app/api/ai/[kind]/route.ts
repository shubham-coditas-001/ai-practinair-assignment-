import { z } from "zod";
import { runApi } from "@/lib/api";
import { userCtx } from "@/lib/ctx";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { id } from "@/lib/schemas";
import { aiEnabled, draftPostmortemSection, draftUpdate, summarizeIncident } from "@/server/ai/service";
import { requireUser } from "@/server/auth/session";

const base = z.object({ incidentId: id });
const update = base.extend({ audience: z.enum(["internal", "stakeholders", "public"]) });
const postmortem = base.extend({ section: z.enum(["summary", "root_cause"]) });

/** POST /api/ai/{summary|update|postmortem}. Returns text only and changes nothing. */
export function POST(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  return runApi(async () => {
    if (!aiEnabled()) throw new NotFoundError();
    const ctx = userCtx(await requireUser());
    // A JSON content type cannot be sent cross-site without a CORS preflight.
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ValidationError("Send JSON.");
    const body: unknown = await req.json().catch(() => {
      throw new ValidationError("Send valid JSON.");
    });
    const { kind } = await params;
    if (kind === "summary") return Response.json(await summarizeIncident(ctx, base.parse(body).incidentId));
    if (kind === "update") {
      const i = update.parse(body);
      return Response.json(await draftUpdate(ctx, i.incidentId, i.audience));
    }
    if (kind === "postmortem") {
      const i = postmortem.parse(body);
      return Response.json(await draftPostmortemSection(ctx, i.incidentId, i.section));
    }
    throw new NotFoundError();
  });
}
