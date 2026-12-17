import type { Prisma } from "@prisma/client";
import type { Ctx } from "@/lib/ctx";

export type AuditEntry = {
  action: string; // "service.update"
  entityType: string;
  entityId: string;
  entityName: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};

const SECRET = /password|hash|secret|token|apikey/i;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));

/** Keeps only fields that changed and drops secrets. Call inside the transaction of the change. */
export async function recordAudit(ctx: Ctx, e: AuditEntry) {
  const keys = new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})]);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const k of keys) {
    if (SECRET.test(k) || k === "updatedAt") continue;
    const [a, b] = [plain(e.before?.[k]), plain(e.after?.[k])];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    before[k] = a;
    after[k] = b;
  }
  // An update that changed nothing leaves no entry.
  if (e.before && e.after && Object.keys(after).length === 0) return;
  await ctx.db.auditLog.create({
    data: {
      actorId: ctx.actor?.id, action: e.action, entityType: e.entityType, entityId: e.entityId, entityName: e.entityName,
      before: e.before ? (before as Prisma.InputJsonValue) : undefined,
      after: e.after ? (after as Prisma.InputJsonValue) : undefined,
      at: ctx.now(),
    },
  });
}
