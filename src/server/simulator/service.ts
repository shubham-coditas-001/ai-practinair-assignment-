import { z } from "zod";
import type { UserCtx } from "@/lib/ctx";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { simulatorKey } from "./key";
import { ENDPOINT, type SimRequest } from "./scenarios";

const text = (label: string, max = 200) => z.string().trim().min(1, `Enter ${label}.`).max(max);
export const simRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("alert"),
    payload: z.object({
      service_key: text("a service"), severity: z.enum(["critical", "high", "warning", "info"]), title: text("a title"),
      description: z.string().max(2000).optional(), fingerprint: text("a fingerprint"), status: z.enum(["firing", "resolved"]),
      occurred_at: z.iso.datetime().optional(),
    }),
  }),
  z.object({
    kind: z.literal("deploy"),
    payload: z.object({ service_key: text("a service"), version: text("a version"), author: text("an author"), deployed_at: z.iso.datetime().optional() }),
  }),
]);

export type SimResult = {
  at: string;
  /** HTTP status, or 0 when the server could not be reached. */
  status: number;
  message: string;
  alertId: string | null;
  incidentNumber: number | null;
  deduplicated: boolean;
};

/** 404 when switched off, for everyone, so a production site does not reveal it. */
export function assertSimulator(ctx: UserCtx) {
  if (!env().SIMULATOR_ENABLED) throw new NotFoundError();
  assertCan(ctx.actor, "admin");
}

const responseBody = z.object({
  alert_id: z.string().nullish(), incident_id: z.string().nullish(), deduplicated: z.boolean().nullish(),
  error: z.object({ message: z.string(), details: z.array(z.object({ field: z.string(), message: z.string() })).nullish() }).nullish(),
});

/** Sends one real HTTP request to our own public webhook, as a monitoring tool would. Never writes rows. */
export async function sendSimulated(ctx: UserCtx, r: SimRequest): Promise<SimResult> {
  assertSimulator(ctx);
  return withSpan("simulator.send", { "simulator.kind": r.kind }, async () => {
    const e = env();
    const base = { at: ctx.now().toISOString(), alertId: null, incidentNumber: null, deduplicated: false };
    let res: Response;
    try {
      res = await fetch(new URL(ENDPOINT[r.kind], e.APP_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": simulatorKey(e.AUTH_SECRET) },
        body: JSON.stringify(r.payload),
        signal: AbortSignal.timeout(15_000),
        redirect: "error",
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === "TimeoutError";
      return { ...base, status: 0, message: timedOut ? "No answer within 15 seconds." : "The webhook could not be reached. Check APP_URL." };
    }
    const body = responseBody.safeParse(await res.json().catch(() => null)).data;
    if (!res.ok) {
      const details = (body?.error?.details ?? []).map((d) => `${d.field}: ${d.message}`).join(" ");
      const hint = res.status === 401 ? "The Simulator key is missing or revoked. Run the seed, or check Integrations." : "";
      return { ...base, status: res.status, message: [body?.error?.message ?? "Request failed.", details, hint].filter(Boolean).join(" ") };
    }
    const incident = body?.incident_id ? await ctx.db.incident.findUnique({ where: { id: body.incident_id }, select: { number: true } }) : null;
    const deduplicated = body?.deduplicated ?? false;
    return {
      ...base, status: res.status, alertId: body?.alert_id ?? null, incidentNumber: incident?.number ?? null, deduplicated,
      message: r.kind === "deploy" ? "Deploy recorded" : deduplicated ? "Repeat counted" : !body?.alert_id ? "Nothing to resolve" : r.payload.status === "resolved" ? "Alert resolved" : "Alert accepted",
    };
  });
}
