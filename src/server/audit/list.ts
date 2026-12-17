import { TZDate } from "@date-fns/tz";
import type { Prisma } from "@prisma/client";
import { addDays } from "date-fns";
import type { Ctx } from "@/lib/ctx";
import { id } from "@/lib/schemas";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";

export const PAGE_SIZE = 50;

export type AuditFilters = {
  actorId?: string;
  entityType?: string;
  entityId?: string;
  /** Inclusive days, "2026-12-17", in timeZone. */
  from?: string;
  to?: string;
  /** Id of the last entry of the previous page. */
  cursor?: string;
};
export type AuditChange = { field: string; before: string; after: string };
export type AuditRow = {
  id: string; at: Date; actor: string; summary: string; entityName: string; href: string | null; changes: AuditChange[];
};

const VERBS: Record<string, string> = {
  create: "created", delete: "deleted", archive: "archived", restore: "restored", activate: "activated",
  deactivate: "deactivated", revoke: "revoked", reorder: "reordered", password_set: "set the password of",
};

/** "deletedAt" -> "deleted at", "triage_rule" -> "triage rule" */
export const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ").toLowerCase();

/** The part between the person and the entity name: "changed tier of". */
export function describeAction(action: string, entityType: string, fields: string[]): string {
  const verb = action.split(".").at(-1) ?? action;
  if (verb === "password_set") return VERBS.password_set;
  const known = VERBS[verb];
  if (known) return `${known} ${words(entityType)}`;
  if (fields.length === 0) return `changed ${words(entityType)}`;
  const shown = fields.slice(0, 3).map(words).join(", ");
  return `changed ${shown}${fields.length > 3 ? ` and ${fields.length - 3} more` : ""} of`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "–";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.length ? v.map((x) => (isObject(x) ? JSON.stringify(x) : show(x))).join(", ") : "–";
  return isObject(v) ? JSON.stringify(v) : String(v);
}

function toChanges(before: unknown, after: unknown): AuditChange[] {
  const [b, a] = [isObject(before) ? before : {}, isObject(after) ? after : {}];
  return [...new Set([...Object.keys(b), ...Object.keys(a)])].map((k) => ({ field: words(k), before: show(b[k]), after: show(a[k]) }));
}

const isId = (v: string) => id.safeParse(v).success;

/** Links for entities that still exist. Deleted and archived ones keep only their last known name. */
async function findLinks(ctx: Ctx, rows: { entityType: string; entityId: string }[]) {
  // entity_id is text, and one value that is not a UUID would fail the whole query.
  const ids = (type: string) =>
    [...new Set(rows.filter((r) => r.entityType === type && isId(r.entityId)).map((r) => r.entityId))];
  const [services, teams, users, integrations] = await Promise.all([
    ctx.db.service.findMany({ where: { id: { in: ids("service") }, archivedAt: null }, select: { id: true, key: true } }),
    ctx.db.team.findMany({ where: { id: { in: ids("team") } }, select: { id: true } }),
    ctx.db.user.findMany({ where: { id: { in: ids("user") } }, select: { id: true, email: true } }),
    ctx.db.integration.findMany({ where: { id: { in: ids("integration") }, revokedAt: null }, select: { id: true } }),
  ]);
  return new Map<string, string>([
    ...services.map((s) => [s.id, `/services/${encodeURIComponent(s.key)}`] as const),
    ...teams.map((t) => [t.id, `/teams/${t.id}`] as const),
    ...users.map((u) => [u.id, `/admin/users?q=${encodeURIComponent(u.email)}`] as const),
    ...integrations.map((i) => [i.id, "/admin/integrations"] as const),
  ]);
}

function dayStart(day: string, timeZone: string, plusDays = 0): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(addDays(new TZDate(y, m - 1, d, timeZone), plusDays).getTime());
}

export async function listAuditLogs(ctx: Ctx, f: AuditFilters = {}): Promise<{ rows: AuditRow[]; nextCursor: string | null }> {
  assertCan(ctx.actor, "admin");
  return withSpan("audit.listAuditLogs", {}, async () => {
    const timeZone = ctx.actor?.timezone ?? "UTC";
    const where: Prisma.AuditLogWhereInput = {
      actorId: f.actorId,
      entityType: f.entityType,
      entityId: f.entityId,
      at: { gte: f.from ? dayStart(f.from, timeZone) : undefined, lt: f.to ? dayStart(f.to, timeZone, 1) : undefined },
    };
    const found = await ctx.db.auditLog.findMany({
      where,
      include: { actor: { select: { name: true } } },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    });
    const page = found.slice(0, PAGE_SIZE);
    const links = await findLinks(ctx, page);
    return {
      rows: page.map((r) => {
        const changes = toChanges(r.before, r.after);
        return {
          id: r.id, at: r.at, actor: r.actor?.name ?? "System", entityName: r.entityName, changes,
          summary: describeAction(r.action, r.entityType, changes.map((c) => c.field)),
          href: links.get(r.entityId) ?? null,
        };
      }),
      nextCursor: found.length > PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    };
  });
}

/** Everyone who can appear as the author of an entry, for the filter. */
export async function listAuditActors(ctx: Ctx) {
  assertCan(ctx.actor, "admin");
  return ctx.db.user.findMany({ where: { auditLogs: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export async function listAuditEntityTypes(ctx: Ctx) {
  assertCan(ctx.actor, "admin");
  const rows = await ctx.db.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } });
  return rows.map((r) => r.entityType);
}
