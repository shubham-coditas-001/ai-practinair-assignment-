import { Prisma, type IncidentSeverity } from "@prisma/client";
import type { Ctx } from "@/lib/ctx";
import { NotFoundError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { cadence, incidentMetrics, stat, trend, type Ratio, type Stat } from "./formulas";
import { weekStarts } from "./period";

export type IncidentMetrics = ReturnType<typeof incidentMetrics>;

type Row = {
  id: string; severity: IncidentSeverity; status: string; detection_source: string;
  started_at: Date; detected_at: Date; declared_at: Date; mitigated_at: Date | null; resolved_at: Date | null;
  paged_at: Date | null; acked_at: Date | null;
};

/**
 * Incidents with the first page of the incident or of any of its alerts, and the first ack in that page's chain.
 * `where` filters alias i. Every time metric in the product comes from this query and formulas.ts.
 */
const incidentRows = (ctx: Ctx, where: Prisma.Sql) => ctx.db.$queryRaw<Row[]>`
  WITH inc AS MATERIALIZED (SELECT i.* FROM incidents i WHERE ${where}),
  candidate AS (
    SELECT inc.id, p.chain_id, p.sent_at FROM inc JOIN pages p ON p.incident_id = inc.id
    UNION ALL
    SELECT inc.id, p.chain_id, p.sent_at FROM inc JOIN alerts a ON a.incident_id = inc.id JOIN pages p ON p.alert_id = a.id
  ),
  first_page AS (SELECT DISTINCT ON (id) id, chain_id, sent_at FROM candidate ORDER BY id, sent_at),
  first_ack AS (
    SELECT f.id, min(p.acked_at) AS acked_at FROM first_page f JOIN pages p ON p.chain_id = f.chain_id GROUP BY f.id
  )
  SELECT inc.id, inc.severity::text AS severity, inc.status::text AS status, inc.detection_source::text AS detection_source,
         inc.started_at, inc.detected_at, inc.declared_at, inc.mitigated_at, inc.resolved_at,
         f.sent_at AS paged_at, a.acked_at
  FROM inc LEFT JOIN first_page f ON f.id = inc.id LEFT JOIN first_ack a ON a.id = inc.id`;

const metricsOf = (r: Row): IncidentMetrics =>
  incidentMetrics({
    startedAt: r.started_at, detectedAt: r.detected_at, declaredAt: r.declared_at, mitigatedAt: r.mitigated_at,
    resolvedAt: r.status === "resolved" ? r.resolved_at : null,
    firstPage: r.paged_at ? { sentAt: r.paged_at } : null, firstAckAt: r.acked_at,
  });

/** Time to detect, acknowledge, mitigate and resolve in ms. Null when not available yet. */
export async function getIncidentMetrics(ctx: Ctx, incidentId: string): Promise<IncidentMetrics> {
  const [row] = await incidentRows(ctx, Prisma.sql`i.id = ${incidentId}::uuid`);
  if (!row) throw new NotFoundError("Incident not found.");
  return metricsOf(row);
}

export type DashboardInput = {
  from: Date;
  /** Exclusive. */
  to: Date;
  severity?: IncidentSeverity; serviceId?: string; teamId?: string;
  /** Decides where weeks start. */
  timeZone?: string;
};
export type MetricStat = Stat & { trend: number | null };
type GroupHead = { id: string; name: string; key?: string };
export type GroupRow = GroupHead & { incidents: number; mttd: Stat; mtta: Stat; mttr: Stat };

/** Counts and averages for one period, compared with the equally long period before it. */
export async function getDashboard(ctx: Ctx, f: DashboardInput) {
  assertCan(ctx.actor, "view");
  return withSpan("metrics.dashboard", {}, async () => {
    const { from, to, severity, serviceId, teamId, timeZone = "UTC" } = f;
    const now = ctx.now();
    const previousFrom = new Date(from.getTime() - (to.getTime() - from.getTime()));
    // Compliance looks only at due times that have passed.
    const dueTo = to < now ? to : now;

    const ofService = Prisma.sql`${serviceId ? Prisma.sql`AND s.id = ${serviceId}::uuid` : Prisma.empty} ${teamId ? Prisma.sql`AND s.team_id = ${teamId}::uuid` : Prisma.empty}`;
    const scope = Prisma.sql`i.deleted_at IS NULL AND i.merged_into_id IS NULL
      ${severity ? Prisma.sql`AND i.severity = ${severity}::"IncidentSeverity"` : Prisma.empty}
      ${serviceId || teamId ? Prisma.sql`AND EXISTS (SELECT 1 FROM incident_services x JOIN services s ON s.id = x.service_id WHERE x.incident_id = i.id ${ofService})` : Prisma.empty}`;
    const declared = Prisma.sql`i.declared_at >= ${from} AND i.declared_at < ${to}`;

    const [rows, links, noise, corrected, postmortems, followUps, updates, repeats] = await Promise.all([
      incidentRows(ctx, Prisma.sql`i.declared_at >= ${previousFrom} AND i.declared_at < ${to} AND ${scope}`),
      ctx.db.$queryRaw<{ incident_id: string; service_id: string; key: string; name: string; team_id: string; team: string }[]>`
        SELECT x.incident_id, s.id AS service_id, s.key, s.name, t.id AS team_id, t.name AS team
        FROM incidents i JOIN incident_services x ON x.incident_id = i.id JOIN services s ON s.id = x.service_id JOIN teams t ON t.id = s.team_id
        WHERE ${declared} AND ${scope} ${ofService}`,
      // Alerts have no incident severity, so that filter does not apply to them.
      ctx.db.$queryRaw<{ id: string; key: string; name: string; alerts: number; ignored: number }[]>`
        SELECT s.id, s.key, s.name, count(*)::int AS alerts,
               (count(*) FILTER (WHERE a.acked_at IS NULL AND a.incident_id IS NULL))::int AS ignored
        FROM alerts a JOIN services s ON s.id = a.service_id
        WHERE a.received_at >= ${from} AND a.received_at < ${to} AND a.severity <> 'info' ${ofService}
        GROUP BY s.id ORDER BY alerts DESC, s.name`,
      ctx.db.$queryRaw<{ n: number }[]>`
        SELECT count(DISTINCT e.incident_id)::int AS n FROM incidents i JOIN timeline_events e ON e.incident_id = i.id
        WHERE ${declared} AND ${scope} AND e.type = 'incident.start_time_changed'`,
      ctx.db.$queryRaw<Ratio[]>`
        SELECT count(*)::int AS total, (count(*) FILTER (WHERE p.published_at <= p.due_at))::int AS part
        FROM postmortems p JOIN incidents i ON i.id = p.incident_id
        WHERE p.required AND p.due_at >= ${from} AND p.due_at < ${dueTo} AND ${scope}`,
      ctx.db.$queryRaw<Ratio[]>`
        SELECT count(*)::int AS total, (count(*) FILTER (WHERE k.status = 'done' AND k.completed_at <= k.due_at))::int AS part
        FROM tasks k JOIN incidents i ON i.id = k.incident_id
        WHERE k.is_follow_up AND k.deleted_at IS NULL AND k.due_at >= ${from} AND k.due_at < ${dueTo} AND ${scope}`,
      ctx.db.$queryRaw<{ incident_id: string; published_at: Date }[]>`
        SELECT u.incident_id, u.published_at FROM status_updates u JOIN incidents i ON i.id = u.incident_id
        WHERE ${declared} AND ${scope} AND i.severity IN ('SEV1', 'SEV2')`,
      ctx.db.$queryRaw<Ratio[]>`
        SELECT count(*)::int AS total, (count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM incidents o JOIN incident_services ox ON ox.incident_id = o.id JOIN incident_services ix ON ix.service_id = ox.service_id
          WHERE ix.incident_id = i.id AND o.id <> i.id AND o.deleted_at IS NULL AND o.merged_into_id IS NULL
            AND o.root_cause_category = i.root_cause_category
            AND o.declared_at < i.declared_at AND o.declared_at >= i.declared_at - interval '90 days')))::int AS part
        FROM incidents i WHERE ${declared} AND ${scope} AND i.root_cause_category IS NOT NULL`,
    ]);

    const all = rows.map((r) => ({ ...r, m: metricsOf(r) }));
    type Item = (typeof all)[number];
    const current = all.filter((r) => r.declared_at >= from);
    const previous = all.filter((r) => r.declared_at < from);
    const pick = (items: Item[], k: keyof IncidentMetrics) => stat(items.map((r) => r.m[k]));
    const compare = (k: keyof IncidentMetrics): MetricStat => {
      const c = pick(current, k);
      return { ...c, trend: trend(c, pick(previous, k)) };
    };

    const byId = new Map(current.map((r) => [r.id, r]));
    const group = (headOf: (l: (typeof links)[number]) => GroupHead): GroupRow[] => {
      // The inner map keeps an incident with two services of one team from counting twice for that team.
      const groups = new Map<string, { head: GroupHead; items: Map<string, Item> }>();
      for (const l of links) {
        const item = byId.get(l.incident_id);
        if (!item) continue;
        const head = headOf(l);
        const g = groups.get(head.id) ?? { head, items: new Map<string, Item>() };
        g.items.set(item.id, item);
        groups.set(head.id, g);
      }
      return [...groups.values()]
        .map(({ head, items }) => {
          const list = [...items.values()];
          return { ...head, incidents: list.length, mttd: pick(list, "ttd"), mtta: pick(list, "tta"), mttr: pick(list, "ttr") };
        })
        .sort((a, b) => b.incidents - a.incidents || a.name.localeCompare(b.name));
    };

    const bySeverity = (items: Item[]) => {
      const out: Record<IncidentSeverity, number> = { SEV1: 0, SEV2: 0, SEV3: 0, SEV4: 0 };
      for (const r of items) out[r.severity]++;
      return out;
    };
    const weeks = weekStarts(from, to, timeZone).map((start) => ({ start, items: [] as Item[] }));
    for (const r of current) weeks.findLast((w) => w.start <= r.declared_at)?.items.push(r);

    const updatesById = new Map<string, Date[]>();
    for (const u of updates) {
      const list = updatesById.get(u.incident_id);
      if (list) list.push(u.published_at);
      else updatesById.set(u.incident_id, [u.published_at]);
    }
    const cadenceTotal: Ratio = { part: 0, total: 0 };
    for (const r of current) {
      const c = cadence(r.severity, r.declared_at, (r.status === "resolved" && r.resolved_at) || now, updatesById.get(r.id) ?? []);
      cadenceTotal.part += c.part;
      cadenceTotal.total += c.total;
    }
    const none: Ratio = { part: 0, total: 0 };

    return {
      incidents: {
        total: current.length, previous: previous.length, bySeverity: bySeverity(current),
        unresolved: current.filter((r) => r.status !== "resolved").length,
      },
      mttd: compare("ttd"), mtta: compare("tta"), mttm: compare("ttm"), mttr: compare("ttr"),
      correctedStarts: corrected[0]?.n ?? 0,
      autoDetected: { part: current.filter((r) => r.detection_source === "auto").length, total: current.length } as Ratio,
      weeks: weeks.map((w) => ({ start: w.start.toISOString(), mttr: pick(w.items, "ttr"), ...bySeverity(w.items) })),
      noisiest: noise.slice(0, 8),
      noise: { part: noise.reduce((a, r) => a + r.ignored, 0), total: noise.reduce((a, r) => a + r.alerts, 0) } as Ratio,
      postmortems: postmortems[0] ?? none,
      followUps: followUps[0] ?? none,
      cadence: cadenceTotal,
      repeats: repeats[0] ?? none,
      byService: group((l) => ({ id: l.service_id, name: l.name, key: l.key })),
      byTeam: group((l) => ({ id: l.team_id, name: l.team })),
    };
  });
}
export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

/** Options for the filter form. */
export async function getFilterOptions(ctx: Ctx) {
  const [services, teams] = await Promise.all([
    ctx.db.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.team.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { services, teams };
}
