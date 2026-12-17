import type { IncidentSeverity, IncidentStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import type { Ctx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { assertCan } from "@/server/auth/permissions";
import { getOnCall } from "@/server/oncall/service";

const day = z.iso.date();
/** Query-string filters, shared by the page and the API. Empty values mean "any". */
export const listFilters = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["active", "investigating", "identified", "monitoring", "resolved"]).optional(),
  severity: z.enum(["SEV1", "SEV2", "SEV3", "SEV4"]).optional(),
  /** Service key. */
  service: z.string().optional(),
  from: day.optional(),
  to: day.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ListFilters = z.input<typeof listFilters>;
export const PAGE_SIZE = 25;

const people = { roles: { select: { role: true, userId: true, user: { select: { name: true } } } } } as const;
const services = { services: { select: { service: { select: { id: true, key: true, name: true } } } } } as const;

/** Active incidents first, then the newest. Dates apply to the declaration, in UTC, both ends included. */
export async function listIncidents(ctx: Ctx, filters: ListFilters) {
  assertCan(ctx.actor, "view");
  const f = listFilters.parse(filters);
  const number = f.q?.match(/^(?:inc-)?(\d{1,9})$/i)?.[1];
  const where: Prisma.IncidentWhereInput = {
    deletedAt: null,
    status: f.status === "active" ? { not: "resolved" } : (f.status as IncidentStatus | undefined),
    severity: f.severity as IncidentSeverity | undefined,
    services: f.service ? { some: { service: { key: f.service } } } : undefined,
    declaredAt: f.from || f.to ? {
      gte: f.from ? new Date(`${f.from}T00:00:00Z`) : undefined,
      lte: f.to ? new Date(`${f.to}T23:59:59.999Z`) : undefined,
    } : undefined,
    OR: f.q ? [
      { title: { contains: f.q, mode: "insensitive" } },
      { description: { contains: f.q, mode: "insensitive" } },
      { customerImpact: { contains: f.q, mode: "insensitive" } },
      ...(number ? [{ number: Number(number) }] : []),
    ] : undefined,
  };
  const [total, items] = await Promise.all([
    ctx.db.incident.count({ where }),
    ctx.db.incident.findMany({
      where, include: { ...people, ...services },
      orderBy: [{ resolvedAt: { sort: "desc", nulls: "first" } }, { declaredAt: "desc" }, { number: "desc" }],
      skip: (f.page - 1) * PAGE_SIZE, take: PAGE_SIZE,
    }),
  ]);
  return { items, total, page: f.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** By id or number ("142"). */
export async function getIncident(ctx: Ctx, idOrNumber: string) {
  assertCan(ctx.actor, "view");
  const byNumber = /^\d{1,9}$/.test(idOrNumber);
  if (!byNumber && !z.uuid().safeParse(idOrNumber).success) throw new NotFoundError("Incident not found.");
  const row = await ctx.db.incident.findFirst({
    where: { deletedAt: null, ...(byNumber ? { number: Number(idOrNumber) } : { id: idOrNumber }) }, include: { ...people, ...services },
  });
  if (!row) throw new NotFoundError("Incident not found.");
  return row;
}

type Row = Awaited<ReturnType<typeof getIncident>>;
/** The public API shape. */
export const toApi = ({ services, roles, createdById, deletedAt: _deleted, remindedForDueAt: _reminded, mergedIntoId, ...i }: Row) => ({
  ...i, createdById, mergedIntoId,
  services: services.map((s) => s.service),
  roles: roles.map((r) => ({ role: r.role, userId: r.userId, name: r.user.name })),
});

/** People who may hold a role, and teams that can be paged. */
export async function getAssignees(ctx: Ctx) {
  assertCan(ctx.actor, "respond");
  const [users, teams] = await Promise.all([
    ctx.db.user.findMany({ where: { active: true, role: { not: "VIEWER" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.team.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { users, teams };
}

/** Everything the declare dialog shows: services, who each would page, and what is already open. */
export async function getDeclareOptions(ctx: Ctx) {
  const { users } = await getAssignees(ctx);
  const rows = await ctx.db.service.findMany({
    where: { archivedAt: null }, orderBy: { name: "asc" },
    select: {
      id: true, name: true, tier: true, customerFacing: true,
      escalationPolicy: { select: { levels: { orderBy: { level: "asc" }, take: 1, select: { userId: true, schedule: { select: { name: true, teamId: true } } } } } },
      incidents: { where: { incident: { status: { not: "resolved" }, deletedAt: null } }, select: { incident: { select: { number: true, title: true } } } },
    },
  });
  const now = ctx.now();
  const onCall = new Map<string, Promise<string | null>>();
  const services = await Promise.all(rows.map(async (s) => {
    const level = s.escalationPolicy.levels[0];
    let pages: string | null = users.find((u) => u.id === level?.userId)?.name ?? null;
    if (level?.schedule) {
      const { teamId, name } = level.schedule;
      if (!onCall.has(teamId)) onCall.set(teamId, getOnCall(ctx, teamId, now).then((o) => o?.user.name ?? null));
      const who = await onCall.get(teamId);
      pages = who ? `${who} (${name})` : null;
    }
    return { id: s.id, name: s.name, pages, open: s.incidents.map((i) => i.incident) };
  }));
  return { services, users };
}
export type DeclareOptions = Awaited<ReturnType<typeof getDeclareOptions>>;
