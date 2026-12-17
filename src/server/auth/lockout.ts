import { createHash } from "node:crypto";
import { inTx, type Ctx } from "@/lib/ctx";

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 15;
const PREFIX = "auth:";

// Hashed, so rate_limits holds no emails or addresses.
const keyOf = (scope: string) => PREFIX + createHash("sha256").update(scope).digest("hex");
const cutoff = (ctx: Ctx) => new Date(ctx.now().getTime() - LOCK_MINUTES * 60_000);

/**
 * Counts an attempt as failed before the password is checked, so parallel guesses cannot pass the limit.
 * Returns false while locked. Call clearAttempts after a correct password.
 * One row per key: window_start is the time of the latest failure, which starts the 15 minutes.
 */
export async function reserveAttempt(ctx: Ctx, scope: string): Promise<boolean> {
  const key = keyOf(scope);
  return inTx(ctx, async (c) => {
    await c.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const row = await c.db.rateLimit.findFirst({ where: { key, windowStart: { gt: cutoff(c) } } });
    if (row && row.count >= MAX_FAILURES) return false;
    await c.db.rateLimit.deleteMany({ where: { key } });
    await c.db.rateLimit.create({ data: { key, windowStart: c.now(), count: (row?.count ?? 0) + 1 } });
    return true;
  });
}

/** Forgets the failures of this scope, and expired ones of others. */
export async function clearAttempts(ctx: Ctx, scope: string) {
  await ctx.db.rateLimit.deleteMany({ where: { key: keyOf(scope) } });
  await ctx.db.rateLimit.deleteMany({ where: { key: { startsWith: PREFIX }, windowStart: { lte: cutoff(ctx) } } });
}
