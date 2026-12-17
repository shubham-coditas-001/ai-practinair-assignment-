import type { ServiceTier } from "@prisma/client";
import type { z } from "zod";
import { inTx, type Ctx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { recordAudit } from "@/server/audit/service";
import { assertCan } from "@/server/auth/permissions";
import { getOnCall, type OnCall } from "@/server/oncall/service";
import type { createServiceSchema, setDependenciesSchema, teamSchema, updateServiceSchema, updateTeamSchema } from "./schemas";

export type Health = "operational" | "degraded" | "outage";

/** Active service by key, or null. */
export function getServiceByKey(ctx: Ctx, key: string) {
  return ctx.db.service.findFirst({ where: { key, archivedAt: null } });
}

/** Services one hop away in either direction (D-06). */
export async function getRelatedServiceIds(ctx: Ctx, serviceId: string): Promise<string[]> {
  const rows = await ctx.db.serviceDependency.findMany({ where: { OR: [{ serviceId }, { dependsOnId: serviceId }] } });
  return [...new Set(rows.map((r) => (r.serviceId === serviceId ? r.dependsOnId : r.serviceId)))];
}

/** Open SEV1 = outage, SEV2/3 = degraded, otherwise operational. */
export function healthFrom(openSeverities: string[]): Health {
  if (openSeverities.includes("SEV1")) return "outage";
  return openSeverities.some((s) => s === "SEV2" || s === "SEV3") ? "degraded" : "operational";
}

export async function getServiceHealth(ctx: Ctx, serviceIds: string[]): Promise<Map<string, Health>> {
  const rows = await ctx.db.incidentService.findMany({
    where: { serviceId: { in: serviceIds }, incident: { status: { not: "resolved" }, deletedAt: null } },
    select: { serviceId: true, incident: { select: { severity: true } } },
  });
  return new Map(serviceIds.map((id) => [id, healthFrom(rows.filter((r) => r.serviceId === id).map((r) => r.incident.severity))]));
}

// ---- Reads ----

/** Active services for pickers. */
export function listServiceOptions(ctx: Ctx) {
  return ctx.db.service.findMany({ where: { archivedAt: null }, select: { id: true, key: true, name: true }, orderBy: { name: "asc" } });
}

/** Choices for the service form. */
export async function getServiceFormOptions(ctx: Ctx) {
  const [teams, policies, services] = await Promise.all([
    ctx.db.team.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.escalationPolicy.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    listServiceOptions(ctx),
  ]);
  return { teams, policies, services };
}
export type ServiceFormOptions = Awaited<ReturnType<typeof getServiceFormOptions>>;

async function onCallByTeam(ctx: Ctx, teamIds: string[]): Promise<Map<string, OnCall | null>> {
  const at = ctx.now();
  return new Map(await Promise.all([...new Set(teamIds)].map(async (id) => [id, await getOnCall(ctx, id, at)] as const)));
}

export async function listServices(ctx: Ctx, f: { teamId?: string; tier?: ServiceTier; health?: Health; archived?: boolean } = {}) {
  const rows = await ctx.db.service.findMany({
    where: { teamId: f.teamId, tier: f.tier, archivedAt: f.archived ? { not: null } : null },
    include: { team: { select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  const [health, onCall] = await Promise.all([getServiceHealth(ctx, rows.map((r) => r.id)), onCallByTeam(ctx, rows.map((r) => r.teamId))]);
  return rows
    .map((r) => ({ ...r, health: health.get(r.id) ?? ("operational" as Health), onCall: onCall.get(r.teamId) ?? null }))
    .filter((r) => !f.health || r.health === f.health);
}

/** Includes archived services, so links from past incidents keep working. */
export async function getServiceDetail(ctx: Ctx, key: string) {
  const linked = { select: { id: true, key: true, name: true, archivedAt: true } };
  const service = await ctx.db.service.findUnique({
    where: { key },
    include: {
      team: { select: { id: true, name: true } },
      escalationPolicy: { include: { levels: { orderBy: { level: "asc" }, include: { schedule: { select: { name: true } } } } } },
      dependsOn: { include: { dependsOn: linked } },
      usedBy: { include: { service: linked } },
    },
  });
  if (!service) throw new NotFoundError("Service not found.");
  const dependsOn = service.dependsOn.map((d) => d.dependsOn);
  const usedBy = service.usedBy.map((d) => d.service);
  const userIds = service.escalationPolicy.levels.flatMap((l) => (l.userId ? [l.userId] : []));
  const [health, onCall, users, incidents, alerts, deploys] = await Promise.all([
    getServiceHealth(ctx, [service.id, ...dependsOn.map((s) => s.id), ...usedBy.map((s) => s.id)]),
    getOnCall(ctx, service.teamId, ctx.now()),
    ctx.db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    ctx.db.incident.findMany({
      where: { deletedAt: null, services: { some: { serviceId: service.id } } },
      select: { id: true, number: true, title: true, severity: true, status: true, declaredAt: true },
      orderBy: { declaredAt: "desc" }, take: 10,
    }),
    ctx.db.alert.findMany({
      where: { serviceId: service.id }, select: { id: true, title: true, severity: true, status: true, count: true, lastSeenAt: true },
      orderBy: { lastSeenAt: "desc" }, take: 10,
    }),
    ctx.db.deployEvent.findMany({ where: { serviceId: service.id }, orderBy: { deployedAt: "desc" }, take: 10 }),
  ]);
  const withHealth = <S extends { id: string; name: string }>(s: S[]) =>
    s.map((x) => ({ ...x, health: health.get(x.id) ?? ("operational" as Health) })).sort((a, b) => a.name.localeCompare(b.name));
  return {
    ...service, dependsOn: withHealth(dependsOn), usedBy: withHealth(usedBy), health: health.get(service.id) ?? ("operational" as Health),
    onCall, incidents, alerts, deploys,
    levels: service.escalationPolicy.levels.map((l) => ({
      level: l.level, timeoutMin: l.timeoutMin,
      target: l.targetType === "schedule" ? (l.schedule?.name ?? "Deleted schedule") : (users.find((u) => u.id === l.userId)?.name ?? "Deleted user"),
    })),
  };
}

const memberSelect = { user: { select: { id: true, name: true, email: true, role: true, active: true } } } as const;

export function listTeams(ctx: Ctx) {
  return ctx.db.team.findMany({
    include: { members: { include: memberSelect, orderBy: { user: { name: "asc" } } }, _count: { select: { services: { where: { archivedAt: null } } } } },
    orderBy: { name: "asc" },
  });
}

export async function getTeam(ctx: Ctx, id: string) {
  const team = await ctx.db.team.findUnique({
    where: { id },
    include: {
      members: { include: memberSelect, orderBy: { user: { name: "asc" } } },
      services: { where: { archivedAt: null }, orderBy: { name: "asc" } },
      schedules: { select: { id: true, name: true, timezone: true } },
    },
  });
  if (!team) throw new NotFoundError("Team not found.");
  const [health, onCall] = await Promise.all([getServiceHealth(ctx, team.services.map((s) => s.id)), getOnCall(ctx, id, ctx.now())]);
  return { ...team, onCall, services: team.services.map((s) => ({ ...s, health: health.get(s.id) ?? ("operational" as Health) })) };
}

/** Active people for the member picker. */
export function listPeople(ctx: Ctx) {
  return ctx.db.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } });
}

// ---- Service changes ----

type ServiceData = z.output<typeof createServiceSchema>;

async function checkServiceRefs(c: Ctx, d: { teamId: string; escalationPolicyId: string }) {
  const [team, policy] = await Promise.all([
    c.db.team.findUnique({ where: { id: d.teamId }, select: { id: true } }),
    c.db.escalationPolicy.findUnique({ where: { id: d.escalationPolicyId }, select: { id: true } }),
  ]);
  if (!team) throw new ValidationError("That team no longer exists.", { teamId: "Choose another team." });
  if (!policy) throw new ValidationError("That escalation policy no longer exists.", { escalationPolicyId: "Choose another policy." });
}

/** Replaces the list. Cycles are allowed; lookups go one hop only. Returns the keys. */
async function writeDependencies(c: Ctx, serviceId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.includes(serviceId)) throw new ValidationError("A service cannot depend on itself.", { dependsOnIds: "Remove this service from its own list." });
  const current = await c.db.serviceDependency.findMany({ where: { serviceId }, select: { dependsOnId: true } });
  const had = new Set(current.map((d) => d.dependsOnId));
  const found = await c.db.service.findMany({ where: { id: { in: unique } }, select: { id: true, key: true, archivedAt: true } });
  // A dependency archived later may stay, but a new one must be active.
  if (found.length !== unique.length || found.some((s) => s.archivedAt && !had.has(s.id)))
    throw new ValidationError("One of the dependencies no longer exists.", { dependsOnIds: "Choose active services only." });
  await c.db.serviceDependency.deleteMany({ where: { serviceId, dependsOnId: { notIn: unique } } });
  await c.db.serviceDependency.createMany({ data: unique.map((dependsOnId) => ({ serviceId, dependsOnId })), skipDuplicates: true });
  return found.map((s) => s.key).sort();
}

const dependencyKeys = async (c: Ctx, serviceId: string) =>
  (await c.db.serviceDependency.findMany({ where: { serviceId }, select: { dependsOn: { select: { key: true } } } })).map((d) => d.dependsOn.key).sort();

const isUniqueError = (e: unknown) => typeof e === "object" && e !== null && "code" in e && e.code === "P2002";

export async function createService(ctx: Ctx, d: ServiceData) {
  return withSpan("catalog.createService", {}, async () => {
    assertCan(ctx.actor, "admin");
    try {
      return await inTx(ctx, async (c) => {
        await checkServiceRefs(c, d);
        const { dependsOnIds, ...data } = d;
        const row = await c.db.service.create({ data });
        const dependsOn = await writeDependencies(c, row.id, dependsOnIds);
        await recordAudit(c, { action: "service.create", entityType: "service", entityId: row.id, entityName: row.name, after: { ...row, dependsOn } });
        return row;
      });
    } catch (e) {
      if (isUniqueError(e)) throw new ValidationError("This key is already in use.", { key: "This key is already in use." });
      throw e;
    }
  });
}

async function lockService(c: Ctx, id: string) {
  await c.db.$queryRaw`SELECT id FROM services WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await c.db.service.findUnique({ where: { id } });
  if (!row) throw new NotFoundError("Service not found.");
  return row;
}

export async function updateService(ctx: Ctx, d: z.output<typeof updateServiceSchema>) {
  return withSpan("catalog.updateService", {}, async () => {
    assertCan(ctx.actor, "admin");
    return inTx(ctx, async (c) => {
      const before = await lockService(c, d.id);
      if (d.key !== undefined && d.key !== before.key)
        throw new ValidationError("The key cannot be changed, because monitors send it.", { key: "The key cannot be changed." });
      await checkServiceRefs(c, d);
      const { id, dependsOnIds, key: _key, ...data } = d;
      const oldDeps = await dependencyKeys(c, id);
      const row = await c.db.service.update({ where: { id }, data });
      const dependsOn = await writeDependencies(c, id, dependsOnIds);
      await recordAudit(c, {
        action: "service.update", entityType: "service", entityId: id, entityName: row.name,
        before: { ...before, dependsOn: oldDeps }, after: { ...row, dependsOn },
      });
      return row;
    });
  });
}

export async function setDependencies(ctx: Ctx, d: z.output<typeof setDependenciesSchema>) {
  assertCan(ctx.actor, "admin");
  return inTx(ctx, async (c) => {
    const service = await lockService(c, d.id);
    const before = await dependencyKeys(c, d.id);
    const dependsOn = await writeDependencies(c, d.id, d.dependsOnIds);
    await recordAudit(c, {
      action: "service.dependencies", entityType: "service", entityId: d.id, entityName: service.name, before: { dependsOn: before }, after: { dependsOn },
    });
  });
}

/** Hides a service from pickers and stops its alerts. History stays. archived=false brings it back. */
export async function archiveService(ctx: Ctx, d: { id: string; archived?: boolean }) {
  assertCan(ctx.actor, "admin");
  const archived = d.archived ?? true;
  return inTx(ctx, async (c) => {
    const before = await lockService(c, d.id);
    if (archived === (before.archivedAt !== null)) return before;
    if (archived) {
      const open = await c.db.incident.findFirst({
        where: { status: { not: "resolved" }, deletedAt: null, services: { some: { serviceId: d.id } } }, select: { number: true },
      });
      if (open) throw new ConflictError(`INC-${open.number} is still open on this service. Resolve it first.`);
    }
    const row = await c.db.service.update({ where: { id: d.id }, data: { archivedAt: archived ? c.now() : null } });
    await recordAudit(c, {
      action: archived ? "service.archive" : "service.restore", entityType: "service", entityId: row.id, entityName: row.name,
      before: { archivedAt: before.archivedAt }, after: { archivedAt: row.archivedAt },
    });
    return row;
  });
}

// ---- Team changes ----

async function writeMembers(c: Ctx, teamId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  const users = await c.db.user.findMany({ where: { id: { in: unique } }, select: { name: true } });
  if (users.length !== unique.length) throw new ValidationError("One of these people no longer exists.", { memberIds: "Choose the members again." });
  await c.db.teamMember.deleteMany({ where: { teamId, userId: { notIn: unique } } });
  await c.db.teamMember.createMany({ data: unique.map((userId) => ({ teamId, userId })), skipDuplicates: true });
  return users.map((u) => u.name).sort();
}

const memberNames = async (c: Ctx, teamId: string) =>
  (await c.db.teamMember.findMany({ where: { teamId }, select: { user: { select: { name: true } } } })).map((m) => m.user.name).sort();

const teamNameTaken = () => new ValidationError("A team with this name already exists.", { name: "A team with this name already exists." });

export async function createTeam(ctx: Ctx, d: z.output<typeof teamSchema>) {
  assertCan(ctx.actor, "admin");
  try {
    return await inTx(ctx, async (c) => {
      const team = await c.db.team.create({ data: { name: d.name } });
      const members = await writeMembers(c, team.id, d.memberIds);
      await recordAudit(c, { action: "team.create", entityType: "team", entityId: team.id, entityName: team.name, after: { name: team.name, members } });
      return team;
    });
  } catch (e) {
    if (isUniqueError(e)) throw teamNameTaken();
    throw e;
  }
}

async function getTeamRow(c: Ctx, id: string) {
  await c.db.$queryRaw`SELECT id FROM teams WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await c.db.team.findUnique({ where: { id } });
  if (!row) throw new NotFoundError("Team not found.");
  return row;
}

export async function updateTeam(ctx: Ctx, d: z.output<typeof updateTeamSchema>) {
  assertCan(ctx.actor, "admin");
  try {
    return await inTx(ctx, async (c) => {
      const before = await getTeamRow(c, d.id);
      const oldMembers = await memberNames(c, d.id);
      const team = await c.db.team.update({ where: { id: d.id }, data: { name: d.name } });
      const members = await writeMembers(c, d.id, d.memberIds);
      await recordAudit(c, {
        action: "team.update", entityType: "team", entityId: team.id, entityName: team.name,
        before: { name: before.name, members: oldMembers }, after: { name: team.name, members },
      });
      return team;
    });
  } catch (e) {
    if (isUniqueError(e)) throw teamNameTaken();
    throw e;
  }
}

export async function setMembers(ctx: Ctx, d: { id: string; memberIds: string[] }) {
  assertCan(ctx.actor, "admin");
  return inTx(ctx, async (c) => {
    const team = await getTeamRow(c, d.id);
    const before = await memberNames(c, d.id);
    const members = await writeMembers(c, d.id, d.memberIds);
    await recordAudit(c, { action: "team.members", entityType: "team", entityId: team.id, entityName: team.name, before: { members: before }, after: { members } });
  });
}

export async function deleteTeam(ctx: Ctx, id: string) {
  assertCan(ctx.actor, "admin");
  return inTx(ctx, async (c) => {
    const team = await getTeamRow(c, id);
    const [services, schedules] = await Promise.all([
      c.db.service.findMany({ where: { teamId: id }, select: { name: true, archivedAt: true }, orderBy: { name: "asc" } }),
      c.db.schedule.findMany({ where: { teamId: id }, select: { name: true }, orderBy: { name: "asc" } }),
    ]);
    const owned = [...services.map((s) => (s.archivedAt ? `${s.name} (archived)` : s.name)), ...schedules.map((s) => s.name)];
    if (owned.length) throw new ConflictError(`${team.name} still owns ${owned.join(", ")}. Give them to another team first.`);
    const members = await memberNames(c, id);
    await c.db.team.delete({ where: { id } });
    await recordAudit(c, { action: "team.delete", entityType: "team", entityId: id, entityName: team.name, before: { name: team.name, members } });
  });
}
