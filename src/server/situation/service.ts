import { Prisma, type IncidentSeverity } from "@prisma/client";
import type { Ctx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { getServiceHealth } from "@/server/catalog/service";
import { getOnCall } from "@/server/oncall/service";

const HOUR = 3600_000;

/** The fields the page shell needs, or null when there is no such incident. */
export async function getIncidentByNumber(ctx: Ctx, number: number) {
  assertCan(ctx.actor, "view");
  if (!Number.isInteger(number) || number < 1 || number > 2_147_483_647) return null;
  return ctx.db.incident.findFirst({
    where: { number, deletedAt: null },
    select: {
      id: true, number: true, title: true, severity: true, status: true, customerImpact: true, description: true,
      mergedInto: { select: { number: true, title: true } }, postmortem: { select: { id: true } },
    },
  });
}

/** The latest severity change or resolution, so the page can announce one made by someone else. */
export async function getLastMajorChange(ctx: Ctx, incidentId: string) {
  const e = await ctx.db.timelineEvent.findFirst({
    where: { incidentId, type: { in: ["incident.severity_changed", "incident.resolved", "incident.reopened"] } },
    orderBy: { seq: "desc" },
    select: { id: true, type: true, actorId: true, actor: { select: { name: true } } },
  });
  return e && { id: e.id, type: e.type, mine: !!e.actorId && e.actorId === ctx.actor?.id, by: e.actor?.name ?? "the system" };
}

/** Affected services with runbooks, and the alerts linked to the incident. */
export async function getIncidentOverview(ctx: Ctx, incidentId: string) {
  assertCan(ctx.actor, "view");
  const row = await ctx.db.incident.findFirst({
    where: { id: incidentId, deletedAt: null },
    select: {
      services: {
        select: { service: { select: { id: true, key: true, name: true, tier: true, runbookUrl: true, team: { select: { name: true } } } } },
        orderBy: { service: { tier: "asc" } },
      },
      alerts: {
        select: { id: true, title: true, severity: true, status: true, count: true, lastSeenAt: true, service: { select: { name: true } } },
        orderBy: [{ status: "asc" }, { severity: "asc" }, { lastSeenAt: "desc" }],
      },
    },
  });
  if (!row) throw new NotFoundError("Incident not found.");
  return { services: row.services.map((s) => s.service), alerts: row.alerts };
}

/**
 * Deploys of affected services from 24 h before the start until now, or until the incident was resolved.
 * The window is anchored to startedAt, so it is the same when the page is opened days later.
 */
export async function getPossibleCauses(ctx: Ctx, incidentId: string) {
  assertCan(ctx.actor, "view");
  const incident = await ctx.db.incident.findFirst({
    where: { id: incidentId, deletedAt: null },
    select: { startedAt: true, resolvedAt: true, services: { select: { serviceId: true } } },
  });
  if (!incident) throw new NotFoundError("Incident not found.");
  const start = incident.startedAt.getTime();
  const deploys = await ctx.db.deployEvent.findMany({
    where: {
      serviceId: { in: incident.services.map((s) => s.serviceId) },
      deployedAt: { gte: new Date(start - 24 * HOUR), lte: incident.resolvedAt ?? ctx.now() },
    },
    include: { service: { select: { name: true, key: true } } },
    orderBy: { deployedAt: "desc" },
    take: 50,
  });
  return deploys.map((d) => {
    /** Negative when the deploy came after the start. */
    const msBeforeStart = start - d.deployedAt.getTime();
    return { id: d.id, version: d.version, author: d.author, deployedAt: d.deployedAt, service: d.service, msBeforeStart, shortlyBefore: msBeforeStart >= 0 && msBeforeStart <= HOUR };
  });
}

/** Services one hop away from the affected ones, with their current health. */
export async function getBlastRadius(ctx: Ctx, incidentId: string) {
  assertCan(ctx.actor, "view");
  const affected = (await ctx.db.incidentService.findMany({ where: { incidentId }, select: { serviceId: true } })).map((s) => s.serviceId);
  const pick = { select: { id: true, key: true, name: true, archivedAt: true } };
  const links = await ctx.db.serviceDependency.findMany({
    where: { OR: [{ serviceId: { in: affected } }, { dependsOnId: { in: affected } }] },
    include: { service: pick, dependsOn: pick },
  });
  const neighbours = (rows: (typeof links)[number]["service"][]) =>
    [...new Map(rows.filter((s) => !s.archivedAt && !affected.includes(s.id)).map((s) => [s.id, s])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const upstream = neighbours(links.filter((l) => affected.includes(l.serviceId)).map((l) => l.dependsOn));
  const downstream = neighbours(links.filter((l) => affected.includes(l.dependsOnId)).map((l) => l.service));
  const health = await getServiceHealth(ctx, [...upstream, ...downstream].map((s) => s.id));
  const withHealth = (s: (typeof upstream)[number]) => ({ id: s.id, key: s.key, name: s.name, health: health.get(s.id) ?? ("operational" as const) });
  return { /** The affected services depend on these. */ upstream: upstream.map(withHealth), /** These depend on the affected services. */ downstream: downstream.map(withHealth) };
}

export type SimilarIncident = {
  number: number; title: string; severity: IncidentSeverity; resolvedAt: Date | null; resolutionSummary: string | null; sharedService: boolean; hasPostmortem: boolean;
};

/** Up to 5 resolved incidents: those sharing a service first, then by text similarity. */
export async function getSimilarIncidents(ctx: Ctx, incidentId: string): Promise<SimilarIncident[]> {
  assertCan(ctx.actor, "view");
  return withSpan("situation.similar", { "incident.id": incidentId }, () => ctx.db.$queryRaw<SimilarIncident[]>(Prisma.sql`
    WITH me AS (SELECT id, title, description FROM incidents WHERE id = ${incidentId}::uuid),
    scored AS (
      SELECT i.*, GREATEST(similarity(i.title, me.title), similarity(i.title || ' ' || i.description, me.title || ' ' || me.description)) AS score,
        EXISTS (
          SELECT 1 FROM incident_services a JOIN incident_services b ON b.service_id = a.service_id
          WHERE a.incident_id = i.id AND b.incident_id = me.id
        ) AS shared
      FROM incidents i CROSS JOIN me
      WHERE i.id <> me.id AND i.status = 'resolved' AND i.deleted_at IS NULL AND i.merged_into_id IS NULL
    )
    SELECT s.number, s.title, s.severity, s.resolved_at AS "resolvedAt", s.resolution_summary AS "resolutionSummary",
      s.shared AS "sharedService", EXISTS (SELECT 1 FROM postmortems p WHERE p.incident_id = s.id) AS "hasPostmortem"
    FROM scored s
    WHERE s.shared OR s.score >= 0.25
    ORDER BY s.shared DESC, s.score DESC, s.resolved_at DESC
    LIMIT 5`));
}

/** Active incidents by severity, the top open alerts, and the time of the last resolved SEV1/2. */
export async function getHomeOverview(ctx: Ctx) {
  assertCan(ctx.actor, "view");
  const openAlert = { status: { not: "resolved" as const } };
  const [incidents, alerts, alertCount, lastMajor] = await Promise.all([
    ctx.db.incident.findMany({
      where: { status: { not: "resolved" }, deletedAt: null, mergedIntoId: null },
      select: {
        id: true, number: true, title: true, severity: true, status: true, startedAt: true, nextUpdateDueAt: true,
        roles: { where: { role: "IC" }, select: { user: { select: { name: true } } } },
        services: { select: { service: { select: { name: true } } } },
      },
      orderBy: [{ severity: "asc" }, { startedAt: "asc" }],
      take: 50,
    }),
    ctx.db.alert.findMany({
      where: openAlert,
      select: { id: true, title: true, severity: true, status: true, count: true, lastSeenAt: true, service: { select: { name: true } } },
      orderBy: [{ status: "asc" }, { severity: "asc" }, { lastSeenAt: "desc" }],
      take: 10,
    }),
    ctx.db.alert.count({ where: openAlert }),
    ctx.db.incident.findFirst({
      where: { severity: { in: ["SEV1", "SEV2"] }, status: "resolved", deletedAt: null, mergedIntoId: null },
      select: { resolvedAt: true },
      orderBy: { resolvedAt: { sort: "desc", nulls: "last" } },
    }),
  ]);
  const now = ctx.now();
  return {
    incidents: incidents.map(({ roles, services, nextUpdateDueAt, ...i }) => ({
      ...i, ic: roles[0]?.user.name ?? null, services: services.map((s) => s.service.name), updateOverdue: !!nextUpdateDueAt && nextUpdateDueAt < now,
    })),
    alerts,
    alertCount,
    daysSinceMajor: lastMajor?.resolvedAt ? Math.floor((now.getTime() - lastMajor.resolvedAt.getTime()) / (24 * HOUR)) : null,
  };
}

/** Who is on call for each team that has a schedule. */
export async function getOnCallNow(ctx: Ctx) {
  assertCan(ctx.actor, "view");
  const teams = await ctx.db.team.findMany({ where: { schedules: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const at = ctx.now();
  return Promise.all(teams.map(async (team) => ({ team, onCall: await getOnCall(ctx, team.id, at) })));
}
