import { z } from "zod";
import { zodFields } from "@/lib/zod-fields";
import { runApi } from "@/lib/api";
import { systemCtx, type Ctx } from "@/lib/ctx";
import { DomainError, ValidationError } from "@/lib/errors";
import { getServiceByKey } from "@/server/catalog/service";
import { authenticateKey, checkRateLimit, RateLimitError } from "./integrations";
import { adapt, cleanTime, normalise } from "./normalise";
import { ingestAlert } from "./service";

export const MAX_BODY_BYTES = 256 * 1024;

/** Stops reading as soon as the body is too large, whatever Content-Length says. */
async function readJson(req: Request): Promise<unknown> {
  const tooLarge = () => new DomainError("payload_too_large", 413, "The body must be 256 kB or smaller.");
  if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  try {
    // Postgres cannot store NUL characters.
    return JSON.parse(Buffer.concat(chunks).toString("utf8"), (_k, v) => (typeof v === "string" ? v.replaceAll("\u0000", "") : v));
  } catch {
    throw new ValidationError("The body is not valid JSON.");
  }
}

type Integration = Awaited<ReturnType<typeof authenticateKey>>;

/** Shared by both webhooks: authenticate, rate limit, read. Adds Retry-After to 429. */
async function handle(req: Request, ctx: Ctx, fn: (integration: Integration, body: unknown) => Promise<Response>) {
  let retryAfter: number | undefined;
  const res = await runApi(async () => {
    try {
      const integration = await authenticateKey(ctx, req.headers.get("x-api-key"));
      await checkRateLimit(ctx, integration.id);
      return await fn(integration, await readJson(req));
    } catch (e) {
      if (e instanceof RateLimitError) retryAfter = e.retryAfterSeconds;
      throw e;
    }
  });
  if (retryAfter) res.headers.set("Retry-After", String(retryAfter));
  return res;
}

const accepted = (body: object) => Response.json(body, { status: 202 });

/** POST /api/v1/alerts */
export function handleAlerts(req: Request, ctx: Ctx = systemCtx()): Promise<Response> {
  return handle(req, ctx, async (integration, body) => {
    const { many, items } = adapt(integration.type, body);
    const ingest = async (item: (typeof items)[number]) => {
      const alert = normalise(item.alert, { now: ctx.now(), source: integration.type, raw: item.raw });
      const r = await ingestAlert(ctx, alert, { integration });
      return { alert_id: r.alertId, incident_id: r.incidentId, deduplicated: r.deduplicated };
    };
    if (!many) return accepted(await ingest(items[0]));
    const results: object[] = [];
    let failed = 0;
    for (const item of items) {
      try {
        results.push(await ingest(item));
      } catch (e) {
        // A bad item must not block the others. Unexpected errors still give 500, so the tool sends the batch again.
        if (!(e instanceof z.ZodError) && !(e instanceof ValidationError)) throw e;
        failed++;
        const fields = e instanceof z.ZodError ? zodFields(e) : (e.fields ?? {});
        const details = Object.entries(fields).map(([field, message]) => ({ field, message }));
        results.push({ error: { code: "invalid_payload", message: "Invalid payload.", details } });
      }
    }
    return Response.json({ results }, { status: failed && failed === items.length ? 422 : 202 });
  });
}

const required = (label: string) => z.string({ message: `${label} is required.` }).trim().min(1, `${label} is required.`).max(200);
const deploy = z.object({
  service_key: required("Service key"),
  version: required("Version"),
  author: required("Author"),
  deployed_at: z.string().pipe(z.coerce.date({ message: "Use an ISO 8601 date and time." })).optional(),
});

/** POST /api/v1/events/deploy. Sending the same timed deploy again returns the stored one. */
export function handleDeploy(req: Request, ctx: Ctx = systemCtx()): Promise<Response> {
  return handle(req, ctx, async (integration, body) => {
    const d = deploy.parse(body);
    const service = await getServiceByKey(ctx, d.service_key);
    if (!service) throw new ValidationError("Invalid payload.", { service_key: `Unknown service "${d.service_key}".` });
    if (integration.serviceId && integration.serviceId !== service.id)
      throw new ValidationError("Invalid payload.", { service_key: "This API key belongs to another service." });
    const data = { serviceId: service.id, version: d.version, author: d.author, deployedAt: cleanTime(d.deployed_at, ctx.now()) };
    const existing = d.deployed_at ? await ctx.db.deployEvent.findFirst({ where: data }) : null;
    const row = existing ?? (await ctx.db.deployEvent.create({ data: { ...data, integrationId: integration.id } }));
    return accepted({ deploy_id: row.id });
  });
}
