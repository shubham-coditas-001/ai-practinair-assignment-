import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { DomainError, NotFoundError, UnauthorizedError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/server/audit/service";
import { assertCan } from "@/server/auth/permissions";

export const INTEGRATION_TYPES = ["generic", "alertmanager", "grafana", "datadog", "sentry"] as const;
export type IntegrationType = (typeof INTEGRATION_TYPES)[number];
export const RATE_LIMIT = 600;

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** Finds the integration for a raw key. Unknown and revoked keys give the same answer. */
export async function authenticateKey(ctx: Ctx, key: string | null) {
  const found = key ? await ctx.db.integration.findUnique({ where: { apiKeyHash: hashKey(key) } }) : null;
  if (!found || found.revokedAt) throw new UnauthorizedError("Send a valid API key in the X-API-Key header.");
  const now = ctx.now();
  // At most one write a minute, so a busy tool does not contend on this row.
  if (!found.lastUsedAt || found.lastUsedAt.getTime() < now.getTime() - 60_000)
    await ctx.db.integration.updateMany({ where: { id: found.id }, data: { lastUsedAt: now } });
  return found;
}

export class RateLimitError extends DomainError {
  constructor(readonly retryAfterSeconds: number) {
    super("rate_limited", 429, "Too many requests. Try again shortly.");
  }
}

/** 600 requests a minute per key, counted in fixed one-minute windows. */
export async function checkRateLimit(ctx: Ctx, integrationId: string) {
  const now = ctx.now().getTime();
  const start = new Date(Math.floor(now / 60_000) * 60_000);
  const key = `integration:${integrationId}`;
  const [{ count }] = await ctx.db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, ${start}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1 RETURNING count`;
  if (count === 1) await ctx.db.rateLimit.deleteMany({ where: { key, windowStart: { lt: start } } });
  if (count > RATE_LIMIT) throw new RateLimitError(Math.max(1, Math.ceil((start.getTime() + 60_000 - now) / 1000)));
}

/** Never returns the key hash. */
export async function listIntegrations(ctx: UserCtx) {
  assertCan(ctx.actor, "admin");
  return ctx.db.integration.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, type: true, lastUsedAt: true, revokedAt: true, service: { select: { name: true, key: true } } },
  });
}

/** Returns the key once; only its hash is stored. */
export async function createIntegration(ctx: UserCtx, i: { name: string; type: IntegrationType; serviceId?: string }) {
  assertCan(ctx.actor, "admin");
  const apiKey = `ihk_${randomBytes(32).toString("base64url")}`;
  try {
    return await inTx(ctx, async (c) => {
      const service = i.serviceId ? await c.db.service.findFirst({ where: { id: i.serviceId, archivedAt: null } }) : null;
      if (i.serviceId && !service) throw new ValidationError("Check the highlighted fields.", { serviceId: "Choose an active service." });
      const row = await c.db.integration.create({ data: { name: i.name, type: i.type, serviceId: i.serviceId, apiKeyHash: hashKey(apiKey) } });
      await recordAudit(c, {
        action: "integration.create", entityType: "integration", entityId: row.id, entityName: row.name,
        after: { name: row.name, type: row.type, service: service?.key ?? null },
      });
      return { id: row.id, apiKey };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw new ValidationError("Check the highlighted fields.", { name: "An integration with this name already exists." });
    throw e;
  }
}

export async function revokeIntegration(ctx: UserCtx, id: string) {
  assertCan(ctx.actor, "admin");
  await inTx(ctx, async (c) => {
    const row = await c.db.integration.findUnique({ where: { id } });
    if (!row) throw new NotFoundError("This integration does not exist.");
    const revokedAt = c.now();
    const { count } = await c.db.integration.updateMany({ where: { id, revokedAt: null }, data: { revokedAt } });
    if (count)
      await recordAudit(c, {
        action: "integration.revoke", entityType: "integration", entityId: id, entityName: row.name, before: { revokedAt: null }, after: { revokedAt },
      });
  });
}
