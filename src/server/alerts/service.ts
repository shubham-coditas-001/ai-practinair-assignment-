import { randomUUID } from "node:crypto";
import type { Alert, AlertSeverity, AlertStatus, Incident, IncidentSeverity, Prisma, Service } from "@prisma/client";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { emitHint } from "@/lib/realtime";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { getRelatedServiceIds, getServiceByKey } from "@/server/catalog/service";
import { declareIncident, linkAlert } from "@/server/incidents/service";
import { notify } from "@/server/notifications/service";
import { ackAlert, cancelPages, startPaging } from "@/server/oncall/service";
import { recordEvent } from "@/server/timeline/service";
import { hashFingerprint, type NormalisedAlert } from "./normalise";
import { isWorse, triage } from "./triage";

export type IngestResult = { alertId: string | null; incidentId: string | null; deduplicated: boolean };
export type IngestOptions = { integration?: { id: string; serviceId: string | null } | null; createdById?: string };

const CORRELATION_MS = 15 * 60_000;
/** One app-wide lock id for "correlate and declare". Released when the transaction ends. */
const CORRELATE_LOCK = 4_040_401;
/** AlertSeverity from worst to mildest. */
const RANK: AlertSeverity[] = ["critical", "high", "warning", "info"];

const lockCorrelation = (c: Ctx) => c.db.$executeRaw`SELECT pg_advisory_xact_lock(${CORRELATE_LOCK}::bigint)`;

/**
 * Dedup, correlate, triage and act in one transaction (FR-4.4 to FR-4.7). Acts as the system, whoever sent it.
 * The payload must already be normalised.
 */
export function ingestAlert(ctx: Ctx, a: NormalisedAlert, o: IngestOptions = {}): Promise<IngestResult> {
  return withSpan("alerts.ingest", { "alert.severity": a.severity, "alert.resolved": a.resolved }, async (span) => {
    const result = await retryOnDeadlock(ctx, () =>
      inTx<Ctx, IngestResult>({ ...ctx, actor: null }, async (c) => {
        const service = await resolveService(c, a.serviceKey, o.integration?.serviceId);
        const fingerprint = a.fingerprint ?? hashFingerprint(service.key, a.title);
        return a.resolved ? resolveAlert(c, service.id, fingerprint) : raiseAlert(c, a, service, fingerprint, o);
      }),
    );
    if (result.alertId) span.setAttribute("alert.id", result.alertId);
    return result;
  });
}

/** Postgres aborts one side of a deadlock. Nothing was kept, so running it again is safe. */
async function retryOnDeadlock<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const deadlock = e instanceof Error && (("code" in e && e.code === "P2034") || /40P01|deadlock/i.test(e.message));
      if (!deadlock || ctx.db !== prisma || attempt === 3) throw e;
      logger.warn({ attempt }, "alert ingestion deadlock, retrying");
    }
  }
}

/** A bound integration decides the service; a different service_key is an error. */
async function resolveService(c: Ctx, key: string | null, boundId?: string | null): Promise<Service> {
  const fail = (message: string) => new ValidationError("Invalid payload.", { service_key: message });
  if (boundId) {
    const bound = await c.db.service.findUniqueOrThrow({ where: { id: boundId } });
    if (bound.archivedAt) throw fail(`The service "${bound.key}" is archived.`);
    if (key && key !== bound.key) throw fail(`This API key only accepts alerts for "${bound.key}".`);
    return bound;
  }
  if (!key) throw fail("Service key is required.");
  const service = await getServiceByKey(c, key);
  if (!service) throw fail(`Unknown service "${key}".`);
  return service;
}

type AlertRow = Alert & { incident: Incident | null };
const isOpen = (i: Incident | null): i is Incident => !!i && i.status !== "resolved" && !i.deletedAt;

async function raiseAlert(c: Ctx, a: NormalisedAlert, service: Service, fingerprint: string, o: IngestOptions): Promise<IngestResult> {
  const now = c.now();
  // Atomic: a concurrent identical alert waits here for the first to commit, then takes the UPDATE branch.
  // The returned severity is still the old one.
  const [row] = await c.db.$queryRaw<{ id: string; severity: AlertSeverity; inserted: boolean }[]>`
    INSERT INTO alerts (id, integration_id, service_id, source, fingerprint, title, description, severity, status, count,
      occurred_at, received_at, last_seen_at, created_by_id, raw_payload, created_at, updated_at)
    VALUES (${randomUUID()}::uuid, ${o.integration?.id ?? null}::uuid, ${service.id}::uuid, ${a.source}, ${fingerprint}, ${a.title},
      ${a.description}, ${a.severity}::"AlertSeverity", 'triggered', 1, ${a.occurredAt}, ${now}, ${now},
      ${o.createdById ?? null}::uuid, ${JSON.stringify(a.raw)}::jsonb, ${now}, ${now})
    ON CONFLICT (service_id, fingerprint) WHERE status <> 'resolved'
    DO UPDATE SET count = alerts.count + 1, last_seen_at = GREATEST(alerts.last_seen_at, EXCLUDED.last_seen_at), updated_at = EXCLUDED.updated_at
    RETURNING id, severity, (xmax = 0) AS inserted`;
  const load = (): Promise<AlertRow> => c.db.alert.findUniqueOrThrow({ where: { id: row.id }, include: { incident: true } });

  const rose = !row.inserted && RANK.indexOf(a.severity) < RANK.indexOf(row.severity);
  if (rose) await c.db.alert.update({ where: { id: row.id }, data: { severity: a.severity, description: a.description, rawPayload: a.raw } });
  let alert = await load();
  if (!row.inserted && isOpen(alert.incident)) {
    await recordEvent(c, {
      incidentId: alert.incident.id, type: "alert.linked",
      payload: { alertId: alert.id, title: alert.title, service: service.name, severity: alert.severity, count: alert.count },
    });
  }
  if (row.inserted || rose) {
    // The old incident is over: a worse signal must be able to open or join another one.
    if (alert.incident && !isOpen(alert.incident)) {
      await c.db.alert.update({ where: { id: alert.id }, data: { incidentId: null, linkedAt: null } });
      alert = await load();
    }
    await decide(c, alert, service);
    alert = await load();
  }
  await emitHint(c.db, { type: "alert.changed", incidentId: alert.incidentId ?? undefined });
  return { alertId: alert.id, incidentId: alert.incidentId, deduplicated: !row.inserted };
}

/** Correlates, then applies the triage rules. Runs for a new alert and when the severity rises. */
async function decide(c: Ctx, alert: AlertRow, service: Service) {
  const t = triage({ severity: alert.severity, tier: service.tier, customerFacing: service.customerFacing });
  const save = (triageOutcome: string) =>
    c.db.alert.update({ where: { id: alert.id }, data: { triageOutcome, suggestedSeverity: t.severity } });
  if (t.action === "store") {
    await save(t.reason);
    return;
  }

  await lockCorrelation(c);
  const incident = alert.incident ?? (await findOpenIncident(c, service.id));
  if (incident) {
    if (!alert.incident) await linkAlert(c, { incidentId: incident.id, alertId: alert.id });
    const worse = isWorse(t.severity, incident.severity);
    await save(
      `${alert.incident ? "Severity rose on an alert already in" : "Joined"} INC-${incident.number}, which was already open.` +
        (worse ? ` Upgrade to ${t.severity} suggested.` : " No new page."),
    );
    if (worse && t.severity) await suggestUpgrade(c, alert, incident, service, t.severity);
    return;
  }

  await save(t.reason);
  if (t.action === "declare") {
    // Also pages on-call, links the alert and writes the timeline.
    await declareIncident(c, {
      title: alert.title, description: alert.description, severity: "SEV1", serviceIds: [service.id], alertId: alert.id,
      detectionSource: alert.source === "manual" ? "human" : "auto",
    });
  } else if (t.action === "page") {
    await startPaging(c, { alertId: alert.id, policyId: service.escalationPolicyId });
  } else {
    const members = await c.db.teamMember.findMany({ where: { teamId: service.teamId, user: { active: true } }, select: { userId: true } });
    if (members.length)
      await notify(c, {
        event: "alert.notice", recipientIds: members.map((m) => m.userId),
        payload: {
          title: alert.title, body: alert.description.slice(0, 300), link: `/alerts?alert=${alert.id}`, severity: alert.severity, service: service.name,
        },
      });
  }
}

/** D-06: one hop, 15 minutes from the last linked alert (or declaration). Same service first, then most recently active. */
async function findOpenIncident(c: Ctx, serviceId: string): Promise<Incident | null> {
  const serviceIds = [serviceId, ...(await getRelatedServiceIds(c, serviceId))];
  const open = await c.db.incident.findMany({
    where: { status: { not: "resolved" }, deletedAt: null, mergedIntoId: null, services: { some: { serviceId: { in: serviceIds } } } },
    include: { services: true, alerts: { where: { linkedAt: { not: null } }, orderBy: { linkedAt: "desc" }, take: 1, select: { linkedAt: true } } },
  });
  const since = c.now().getTime() - CORRELATION_MS;
  const ranked = open
    .map((i) => ({ id: i.id, same: i.services.some((s) => s.serviceId === serviceId), at: (i.alerts[0]?.linkedAt ?? i.declaredAt).getTime() }))
    .filter((x) => x.at >= since)
    .sort((a, b) => Number(b.same) - Number(a.same) || b.at - a.at);
  for (const { id } of ranked) {
    // Someone may be resolving it right now: lock it, then look again.
    await c.db.$queryRaw`SELECT id FROM incidents WHERE id = ${id}::uuid FOR UPDATE`;
    const incident = await c.db.incident.findUnique({ where: { id } });
    if (isOpen(incident)) return incident;
  }
  return null;
}

const incidentIc = async (c: Ctx, incidentId: string) =>
  (await c.db.incidentRole.findFirst({ where: { incidentId, role: "IC" }, select: { userId: true } }))?.userId;

/** D-07: tells the IC, or pages on-call when there is none. */
async function suggestUpgrade(c: Ctx, alert: Alert, incident: Incident, service: Service, to: IncidentSeverity) {
  const ic = await incidentIc(c, incident.id);
  if (!ic) return startPaging(c, { incidentId: incident.id, policyId: service.escalationPolicyId });
  await notify(c, {
    event: "incident.suggest_upgrade", recipientIds: [ic],
    payload: {
      title: `INC-${incident.number}: consider raising to ${to}`, body: `${alert.title} (${service.name})`,
      link: `/incidents/${incident.number}`, severity: to, service: service.name,
    },
  });
}

/** Resolves the open alert and cancels its pages. The incident stays open (FR-4.7). Unknown alerts are ignored. */
async function resolveAlert(c: Ctx, serviceId: string, fingerprint: string): Promise<IngestResult> {
  const now = c.now();
  const [row] = await c.db.$queryRaw<{ id: string }[]>`
    UPDATE alerts SET status = 'resolved', resolved_at = ${now}, last_seen_at = ${now}, updated_at = ${now}
    WHERE service_id = ${serviceId}::uuid AND fingerprint = ${fingerprint} AND status <> 'resolved' RETURNING id`;
  if (!row) return { alertId: null, incidentId: null, deduplicated: false };
  const alert = await c.db.alert.findUniqueOrThrow({ where: { id: row.id }, include: { incident: true, service: true } });
  const { incident } = alert;
  // Two last alerts resolving at once must not each see the other as still open.
  if (incident) await lockCorrelation(c);
  await cancelPages(c, { alertId: alert.id });
  if (isOpen(incident)) {
    await recordEvent(c, { incidentId: incident.id, type: "alert.resolved", payload: { alertId: alert.id, title: alert.title, service: alert.service.name } });
    const stillOpen = await c.db.alert.count({ where: { incidentId: incident.id, status: { not: "resolved" } } });
    const ic = stillOpen ? null : await incidentIc(c, incident.id);
    if (ic)
      await notify(c, {
        event: "incident.alerts_cleared", recipientIds: [ic],
        payload: {
          title: `INC-${incident.number}: all alerts cleared`, body: "Check the service, then resolve the incident when it is stable.",
          link: `/incidents/${incident.number}`,
        },
      });
  }
  await emitHint(c.db, { type: "alert.changed", incidentId: incident?.id });
  return { alertId: alert.id, incidentId: alert.incidentId, deduplicated: false };
}

/** FR-4.10: creates a "manual" alert that goes through normal triage (D-08). */
export async function reportIssue(ctx: UserCtx, i: { title: string; serviceId: string; severity: AlertSeverity; description: string }) {
  assertCan(ctx.actor, "report_issue");
  const service = await ctx.db.service.findFirst({ where: { id: i.serviceId, archivedAt: null }, select: { key: true } });
  if (!service) throw new ValidationError("Check the highlighted fields.", { serviceId: "Choose a service." });
  return ingestAlert(
    ctx,
    {
      source: "manual", serviceKey: service.key, severity: i.severity, title: i.title, description: i.description, fingerprint: null,
      occurredAt: ctx.now(), resolved: false, raw: { title: i.title, severity: i.severity, description: i.description },
    },
    { createdById: ctx.actor.id },
  );
}

/** Services a report can be about. */
export async function reportableServices(ctx: UserCtx) {
  assertCan(ctx.actor, "report_issue");
  return ctx.db.service.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export async function acknowledgeAlert(ctx: UserCtx, alertId: string) {
  assertCan(ctx.actor, "respond");
  await ackAlert(ctx, { alertId, byUserId: ctx.actor.id });
}

export type AlertFilters = { status?: AlertStatus | "open" | "all"; service?: string; source?: string; severity?: AlertSeverity; page?: number };
export const ALERTS_PER_PAGE = 50;

/** Ordered by first receipt, so repeats do not move rows (FR-4.11). `service` is a service key. */
export async function listAlerts(ctx: UserCtx, f: AlertFilters) {
  assertCan(ctx.actor, "view");
  const status = f.status ?? "open";
  const where: Prisma.AlertWhereInput = {
    status: status === "open" ? { not: "resolved" } : status === "all" ? undefined : status,
    service: f.service ? { key: f.service } : undefined, source: f.source, severity: f.severity,
  };
  const [rows, total] = await Promise.all([
    ctx.db.alert.findMany({
      where, orderBy: [{ receivedAt: "desc" }, { id: "asc" }], take: ALERTS_PER_PAGE, skip: ((f.page ?? 1) - 1) * ALERTS_PER_PAGE,
      omit: { rawPayload: true, description: true },
      include: { service: { select: { name: true, key: true } }, incident: { select: { number: true } } },
    }),
    ctx.db.alert.count({ where }),
  ]);
  return { rows, total };
}

export async function alertFilterOptions(ctx: UserCtx) {
  assertCan(ctx.actor, "view");
  const [services, sources, integrations] = await Promise.all([
    ctx.db.service.findMany({ select: { key: true, name: true }, orderBy: { name: "asc" } }),
    ctx.db.alert.findMany({ distinct: ["source"], select: { source: true }, orderBy: { source: "asc" } }),
    ctx.db.integration.count({ where: { revokedAt: null } }),
  ]);
  return { services, sources: sources.map((s) => s.source), hasIntegrations: integrations > 0 };
}

export async function getAlert(ctx: UserCtx, id: string) {
  assertCan(ctx.actor, "view");
  const alert = await ctx.db.alert.findUnique({
    where: { id },
    include: {
      service: { select: { name: true, key: true } }, incident: { select: { number: true } },
      pages: { orderBy: { sentAt: "asc" }, select: { id: true, level: true, status: true, sentAt: true, user: { select: { name: true } } } },
    },
  });
  if (!alert) throw new NotFoundError("This alert does not exist.");
  const people = await ctx.db.user.findMany({
    where: { id: { in: [alert.ackedById, alert.createdById].filter((x) => x !== null) } }, select: { id: true, name: true },
  });
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? null;
  return { ...alert, ackedByName: name(alert.ackedById), reportedByName: name(alert.createdById) };
}
