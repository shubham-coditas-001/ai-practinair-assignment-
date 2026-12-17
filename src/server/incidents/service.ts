import type { DetectionSource, Incident, IncidentRoleType, IncidentSeverity, IncidentStatus, Prisma } from "@prisma/client";
import { inTx, type Ctx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { httpUrl } from "@/lib/schemas";
import { withSpan } from "@/lib/telemetry";
import { recordAudit } from "@/server/audit/service";
import { assertCan } from "@/server/auth/permissions";
import { notify } from "@/server/notifications/service";
import { cancelPages, pageTeam, startPaging } from "@/server/oncall/service";
import { createForIncident } from "@/server/postmortem/service";
import { convertToFollowUps } from "@/server/tasks/service";
import { recordEvent } from "@/server/timeline/service";
import { nextUpdateDue } from "./cadence";
import { isBackward, isMajor, ROLE_LABEL, TRANSITIONS } from "./rules";

const FOLLOW_UP_DAYS = 14;

export type IncidentAccess = { incident: Incident; icId: string | null; commsId: string | null; participantIds: string[] };
/** Loads an incident by id with the role facts that can() needs. Throws NotFoundError. */
export async function loadIncident(ctx: Ctx, id: string): Promise<IncidentAccess> {
  const row = await ctx.db.incident.findFirst({ where: { id, deletedAt: null }, include: { roles: true } });
  if (!row) throw new NotFoundError("Incident not found.");
  const { roles, ...incident } = row;
  return {
    incident,
    icId: roles.find((r) => r.role === "IC")?.userId ?? null,
    commsId: roles.find((r) => r.role === "COMMS")?.userId ?? null,
    participantIds: [...new Set(roles.map((r) => r.userId))],
  };
}

/** Locks the row, so changes to one incident run one after another, then checks the caller's version. */
async function lockIncident(c: Ctx, id: string, version?: number): Promise<IncidentAccess> {
  await c.db.$queryRaw`SELECT id FROM incidents WHERE id = ${id}::uuid FOR UPDATE`;
  const access = await loadIncident(c, id);
  if (version !== undefined && version !== access.incident.version)
    throw new ConflictError("Someone else updated this incident. Review and save again.", "stale_version");
  return access;
}

const save = (c: Ctx, id: string, data: Prisma.IncidentUncheckedUpdateInput) =>
  c.db.incident.update({ where: { id }, data: { ...data, version: { increment: 1 } } });

const text = (value: string | undefined, field: string, message: string) => {
  const v = value?.trim();
  if (!v) throw new ValidationError(message, { [field]: message });
  return v;
};

const payloadFor = (i: Incident, title: string) => ({
  title, body: `INC-${i.number} ${i.title}`, link: `/incidents/${i.number}`, severity: i.severity,
});

/** A person who can be given a role: active and not a Viewer. */
async function assignable(c: Ctx, userId: string) {
  const user = await c.db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, active: true, role: true } });
  if (!user?.active) throw new ValidationError("Choose an active user.", { userId: "Choose an active user." });
  if (user.role === "VIEWER") throw new ValidationError("A Viewer cannot be assigned to an incident.", { userId: "A Viewer cannot be assigned." });
  return user;
}

/** Puts a user in a single-holder role. The earlier holder stays on as a responder. */
async function setRole(c: Ctx, i: Incident, role: "IC" | "COMMS" | "SCRIBE", userId: string | null) {
  const current = await c.db.incidentRole.findFirst({ where: { incidentId: i.id, role }, include: { user: { select: { name: true } } } });
  if (current?.userId === userId || (!current && !userId)) return;
  const user = userId ? await assignable(c, userId) : null;
  if (current) {
    await c.db.incidentRole.delete({ where: { incidentId_userId_role: { incidentId: i.id, userId: current.userId, role } } });
    await recordEvent(c, { incidentId: i.id, type: "role.removed", payload: { role, user: current.user.name } });
    await c.db.incidentRole.createMany({
      data: [{ incidentId: i.id, userId: current.userId, role: "RESPONDER", assignedAt: c.now() }], skipDuplicates: true,
    });
  }
  if (!user) return;
  await c.db.incidentRole.create({ data: { incidentId: i.id, userId: user.id, role, assignedAt: c.now() } });
  await recordEvent(c, { incidentId: i.id, type: "role.assigned", payload: { role, user: user.name } });
  if (user.id !== c.actor?.id)
    await notify(c, { event: "incident.role_assigned", recipientIds: [user.id], payload: payloadFor(i, `You are ${ROLE_LABEL[role]} on INC-${i.number}`) });
}

/** Returns false when the user was already on the incident. */
async function addPerson(c: Ctx, i: Incident, userId: string, tell: boolean): Promise<boolean> {
  if (await c.db.incidentRole.findFirst({ where: { incidentId: i.id, userId } })) return false;
  const user = await assignable(c, userId);
  await c.db.incidentRole.create({ data: { incidentId: i.id, userId, role: "RESPONDER", assignedAt: c.now() } });
  await recordEvent(c, { incidentId: i.id, type: "responder.added", payload: { user: user.name } });
  if (tell && userId !== c.actor?.id)
    await notify(c, { event: "incident.responder_added", recipientIds: [userId], payload: payloadFor(i, `You were added to INC-${i.number}`) });
  return true;
}

export type DeclareInput = {
  title: string;
  severity: IncidentSeverity;
  serviceIds: string[];
  description?: string;
  customerImpact?: string;
  startedAt?: Date;
  detectedAt?: Date;
  /** Links the alert; started/detected come from it. Returns the existing incident if the alert already has one. */
  alertId?: string;
  detectionSource?: DetectionSource;
  icId?: string;
};
/**
 * Declares an incident and writes its timeline. Sets nextUpdateDueAt. Pages the first service's policy for SEV1/2
 * (a system actor leaves IC empty; a user becomes IC), unless the alert's chain is already active or acked.
 */
export async function declareIncident(ctx: Ctx, input: DeclareInput): Promise<Incident> {
  assertCan(ctx.actor, "respond");
  return withSpan("incidents.declare", { "incident.severity": input.severity }, () =>
    inTx(ctx, async (c) => {
      const now = c.now();
      const title = text(input.title, "title", "Enter a title.");
      // The lock makes a second declaration from the same alert wait, then find the first one.
      if (input.alertId) await c.db.$queryRaw`SELECT id FROM alerts WHERE id = ${input.alertId}::uuid FOR UPDATE`;
      const alert = input.alertId ? await c.db.alert.findUnique({ where: { id: input.alertId } }) : null;
      if (input.alertId && !alert) throw new NotFoundError("Alert not found.");
      if (alert?.incidentId) return (await loadIncident(c, alert.incidentId)).incident;

      const serviceIds = [...new Set([...(alert ? [alert.serviceId] : []), ...input.serviceIds])];
      if (!serviceIds.length) throw new ValidationError("Choose at least one service.", { serviceIds: "Choose at least one service." });
      const services = await c.db.service.findMany({ where: { id: { in: serviceIds }, OR: [{ archivedAt: null }, { id: alert?.serviceId ?? serviceIds[0] }] } });
      if (services.length !== serviceIds.length || (!alert && services.some((s) => s.archivedAt)))
        throw new ValidationError("A chosen service no longer exists.", { serviceIds: "A chosen service no longer exists." });
      if (input.startedAt && input.startedAt > now)
        throw new ValidationError("The start time cannot be in the future.", { startedAt: "The start time cannot be in the future." });

      const detectedAt = alert?.receivedAt ?? input.detectedAt ?? now;
      const starts = [input.startedAt, alert?.occurredAt].filter((d): d is Date => !!d);
      const startedAt = new Date(Math.min(...(starts.length ? starts : [now]).map((d) => d.getTime()), detectedAt.getTime()));
      const created = await c.db.incident.create({
        data: {
          title, severity: input.severity, description: input.description?.trim() ?? "", customerImpact: input.customerImpact?.trim() ?? "",
          startedAt, detectedAt, declaredAt: now, acknowledgedAt: alert?.ackedAt,
          detectionSource: input.detectionSource ?? (alert && !alert.createdById ? "auto" : "human"),
          nextUpdateDueAt: nextUpdateDue(input.severity, now), createdById: c.actor?.id,
          services: { create: serviceIds.map((serviceId) => ({ serviceId })) },
        },
      });
      const incident = await c.db.incident.update({
        where: { id: created.id }, data: { warRoomUrl: `https://meet.example.com/inc-${created.number}` },
      });
      if (alert) {
        await attachAlert(c, incident.id, alert.id);
        await adoptPages(c, incident.id, alert.id);
      }
      await recordEvent(c, { incidentId: incident.id, type: "incident.declared", payload: { severity: input.severity, automatic: !c.actor } });

      const major = isMajor(input.severity);
      const icId = input.icId ?? (major ? (c.actor?.id ?? alert?.ackedById) : null);
      if (icId) await setRole(c, incident, "IC", icId);
      if (alert?.ackedById && alert.ackedById !== icId) await addPerson(c, incident, alert.ackedById, false);

      if (major && !alert?.ackedAt) {
        const active = alert && (await c.db.page.findFirst({ where: { alertId: alert.id, status: "sent" } }));
        if (!active) {
          const policyId = services.find((s) => s.id === serviceIds[0])!.escalationPolicyId;
          await startPaging(c, { alertId: alert?.id, incidentId: incident.id, policyId });
        }
      }
      // Paging can change the row, for example an immediate ack.
      return (await loadIncident(c, incident.id)).incident;
    }),
  );
}

async function attachAlert(c: Ctx, incidentId: string, alertId: string) {
  const alert = await c.db.alert.update({
    where: { id: alertId }, data: { incidentId, linkedAt: c.now() }, include: { service: { select: { name: true } } },
  });
  await c.db.incidentService.createMany({ data: [{ incidentId, serviceId: alert.serviceId }], skipDuplicates: true });
  await recordEvent(c, {
    incidentId, type: "alert.linked", occurredAt: alert.occurredAt,
    payload: { alertId, title: alert.title, service: alert.service.name, severity: alert.severity, count: alert.count },
  });
}

/** Pages sent for the alert before the incident existed join the incident and its timeline. */
async function adoptPages(c: Ctx, incidentId: string, alertId: string) {
  const pages = await c.db.page.findMany({ where: { alertId, incidentId: null }, include: { user: { select: { name: true } } }, orderBy: { sentAt: "asc" } });
  for (const p of pages) {
    await recordEvent(c, { incidentId, type: "page.sent", occurredAt: p.sentAt, payload: { pageId: p.id, user: p.user.name, level: p.level, repeat: p.repeat } });
    if (p.ackedAt && p.status === "acknowledged") {
      const by = p.ackedById && p.ackedById !== p.userId ? await c.db.user.findUnique({ where: { id: p.ackedById } }) : null;
      await recordEvent(c, { incidentId, type: "page.acknowledged", occurredAt: p.ackedAt, payload: { pageId: p.id, user: by?.name ?? p.user.name } });
    }
  }
  await c.db.page.updateMany({ where: { alertId, incidentId: null }, data: { incidentId } });
}

/** Links an alert to an open incident: sets alert.incidentId/linkedAt, adds its service, writes the timeline. */
export async function linkAlert(ctx: Ctx, i: { incidentId: string; alertId: string }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await inTx(ctx, async (c) => {
    const { incident } = await lockIncident(c, i.incidentId);
    if (incident.status === "resolved") throw new ConflictError("This incident is resolved. Reopen it first.");
    await c.db.$queryRaw`SELECT id FROM alerts WHERE id = ${i.alertId}::uuid FOR UPDATE`;
    const alert = await c.db.alert.findUnique({ where: { id: i.alertId } });
    if (!alert) throw new NotFoundError("Alert not found.");
    if (alert.incidentId === i.incidentId) return;
    if (alert.incidentId) throw new ConflictError("This alert is already linked to another incident.");
    await attachAlert(c, i.incidentId, i.alertId);
    await adoptPages(c, i.incidentId, i.alertId);
  });
}

/** Called by on-call when someone acks: sets acknowledgedAt if empty, adds them, makes them IC if SEV1/2 has none (D-02). */
export async function onAcknowledged(ctx: Ctx, i: { incidentId: string; userId: string }): Promise<void> {
  await inTx(ctx, async (c) => {
    const { incident, icId } = await lockIncident(c, i.incidentId);
    if (!incident.acknowledgedAt) await save(c, incident.id, { acknowledgedAt: c.now() });
    // An ack must never fail because of the role: someone since demoted or deactivated still stops the paging.
    const user = await c.db.user.findUnique({ where: { id: i.userId }, select: { active: true, role: true } });
    if (!user?.active || user.role === "VIEWER") return;
    if (incident.status !== "resolved" && isMajor(incident.severity) && !icId) await setRole(c, incident, "IC", i.userId);
    else await addPerson(c, incident, i.userId, false);
  });
}

/** Enforces transitions and permissions. Resolving needs a summary and cancels pages and creates the postmortem. */
export async function changeStatus(
  ctx: Ctx,
  i: { incidentId: string; to: IncidentStatus; reason?: string; summary?: string; version?: number; followUpTaskIds?: string[]; followUpDueAt?: Date },
): Promise<Incident> {
  return withSpan("incidents.changeStatus", { "incident.id": i.incidentId, "incident.status": i.to }, () =>
    inTx(ctx, async (c) => {
      const { incident, icId } = await lockIncident(c, i.incidentId, i.version);
      const from = incident.status;
      const back = isBackward(from, i.to);
      assertCan(c.actor, back ? "incident.revert" : "incident.command", { icId });
      if (!TRANSITIONS[from].includes(i.to)) throw new ConflictError(`An incident cannot move from ${from} to ${i.to}.`, "illegal_transition");
      const now = c.now();
      const incidentId = incident.id;

      if (i.to === "resolved") {
        const summary = text(i.summary, "summary", "Enter a short resolution summary.");
        const major = isMajor(incident.severity);
        if (major && !icId) throw new ConflictError("Assign an Incident Commander before resolving.", "ic_required");
        const updated = await save(c, incidentId, {
          status: "resolved", resolvedAt: now, mitigatedAt: incident.mitigatedAt ?? now, resolutionSummary: summary, nextUpdateDueAt: null,
        });
        await recordEvent(c, { incidentId, type: "incident.resolved", payload: { summary } });
        await cancelPages(c, { incidentId });
        if (i.followUpTaskIds?.length)
          await convertToFollowUps(c, {
            incidentId, taskIds: i.followUpTaskIds, dueAt: i.followUpDueAt ?? new Date(now.getTime() + FOLLOW_UP_DAYS * 86_400_000),
          });
        if (major) await createForIncident(c, { incidentId, ownerId: icId! });
        return updated;
      }

      const reason = back ? text(i.reason, "reason", "Enter a reason.") : i.reason?.trim() || undefined;
      if (from === "resolved") {
        const updated = await save(c, incidentId, { status: i.to, resolvedAt: null, nextUpdateDueAt: nextUpdateDue(incident.severity, now) });
        await recordEvent(c, {
          incidentId, type: "incident.reopened", payload: { reason: reason!, previousResolvedAt: incident.resolvedAt?.toISOString() ?? "" },
        });
        const pm = await c.db.postmortem.findUnique({ where: { incidentId } });
        if (pm) await createForIncident(c, { incidentId, ownerId: pm.ownerId, required: pm.required });
        return updated;
      }
      const updated = await save(c, incidentId, { status: i.to });
      await recordEvent(c, { incidentId, type: "incident.status_changed", payload: { from, to: i.to, reason } });
      return updated;
    }),
  );
}

const refuseResolved = (i: Incident) => {
  if (i.status === "resolved") throw new ConflictError("This incident is resolved. Reopen it first.");
};

export async function changeSeverity(
  ctx: Ctx, i: { incidentId: string; to: IncidentSeverity; reason: string; version?: number },
): Promise<Incident> {
  return withSpan("incidents.changeSeverity", { "incident.id": i.incidentId, "incident.severity": i.to }, () =>
    inTx(ctx, async (c) => {
      const { incident, icId } = await lockIncident(c, i.incidentId, i.version);
      assertCan(c.actor, "incident.command", { icId });
      refuseResolved(incident);
      const reason = text(i.reason, "reason", "Enter a reason.");
      if (incident.severity === i.to) throw new ValidationError("Choose a different severity.", { to: "Choose a different severity." });
      const last = await c.db.statusUpdate.findFirst({ where: { incidentId: incident.id }, orderBy: { publishedAt: "desc" } });
      const updated = await save(c, incident.id, { severity: i.to, nextUpdateDueAt: nextUpdateDue(i.to, last?.publishedAt ?? incident.declaredAt) });
      await recordEvent(c, { incidentId: incident.id, type: "incident.severity_changed", payload: { from: incident.severity, to: i.to, reason } });
      if (isMajor(i.to) && !isMajor(incident.severity)) {
        // SEV1/2 need an IC: whoever raises it takes the role until it is handed over.
        if (!icId && c.actor) await setRole(c, updated, "IC", c.actor.id);
        if (!incident.acknowledgedAt) {
          const link = await c.db.incidentService.findFirst({
            where: { incidentId: incident.id }, include: { service: true }, orderBy: [{ service: { tier: "asc" } }, { service: { key: "asc" } }],
          });
          if (link) await startPaging(c, { incidentId: incident.id, policyId: link.service.escalationPolicyId });
        }
      }
      return updated;
    }),
  );
}

/** A flag separate from status: customers are no longer affected. */
export async function setMitigated(ctx: Ctx, i: { incidentId: string; mitigated: boolean; version?: number }): Promise<Incident> {
  return inTx(ctx, async (c) => {
    const { incident, icId } = await lockIncident(c, i.incidentId, i.version);
    assertCan(c.actor, "incident.command", { icId });
    refuseResolved(incident);
    if (!!incident.mitigatedAt === i.mitigated) return incident;
    const updated = await save(c, incident.id, { mitigatedAt: i.mitigated ? c.now() : null });
    await recordEvent(c, { incidentId: incident.id, type: "incident.mitigated", payload: { mitigated: i.mitigated } });
    return updated;
  });
}

/** Assigns, hands over or (userId null) clears IC, Comms Lead or Scribe. */
export async function assignRole(
  ctx: Ctx, i: { incidentId: string; role: Exclude<IncidentRoleType, "RESPONDER">; userId: string | null },
): Promise<void> {
  await inTx(ctx, async (c) => {
    const { incident, icId } = await lockIncident(c, i.incidentId);
    assertCan(c.actor, "incident.command", { icId });
    if (i.role === "IC" && !i.userId && isMajor(incident.severity))
      throw new ConflictError("A SEV1 or SEV2 incident needs an Incident Commander. Hand over instead.", "ic_required");
    await setRole(c, incident, i.role, i.userId);
    await save(c, incident.id, {});
  });
}

/** Adds people directly, and pages the on-call user of each team. Returns the teams where nobody was on call. */
export async function addResponders(
  ctx: Ctx, i: { incidentId: string; userIds?: string[]; teamIds?: string[] },
): Promise<{ teamsWithoutOnCall: string[] }> {
  assertCan(ctx.actor, "respond");
  return inTx(ctx, async (c) => {
    const { incident } = await lockIncident(c, i.incidentId);
    refuseResolved(incident);
    for (const userId of new Set(i.userIds)) await addPerson(c, incident, userId, true);
    const teamsWithoutOnCall: string[] = [];
    for (const teamId of new Set(i.teamIds)) {
      const team = await c.db.team.findUnique({ where: { id: teamId } });
      if (!team) throw new NotFoundError("Team not found.");
      const userId = await pageTeam(c, { incidentId: incident.id, teamId });
      if (userId) await addPerson(c, incident, userId, false);
      else teamsWithoutOnCall.push(team.name);
    }
    return { teamsWithoutOnCall };
  });
}

/** The IC can remove anyone who only responds; people can remove themselves. */
export async function removeResponder(ctx: Ctx, i: { incidentId: string; userId: string }): Promise<void> {
  await inTx(ctx, async (c) => {
    const { incident, icId } = await lockIncident(c, i.incidentId);
    assertCan(c.actor, c.actor?.id === i.userId ? "respond" : "incident.command", { icId });
    const row = await c.db.incidentRole.findFirst({ where: { incidentId: incident.id, userId: i.userId, role: "RESPONDER" }, include: { user: true } });
    if (!row) return;
    await c.db.incidentRole.delete({ where: { incidentId_userId_role: { incidentId: incident.id, userId: i.userId, role: "RESPONDER" } } });
    await recordEvent(c, { incidentId: incident.id, type: "responder.removed", payload: { user: row.user.name } });
  });
}

export type UpdateIncidentInput = {
  incidentId: string;
  version: number;
  title?: string;
  description?: string;
  customerImpact?: string;
  /** Only earlier than the current value (D-03). */
  startedAt?: Date;
  warRoomUrl?: string;
  detectionSource?: DetectionSource;
  rootCauseCategory?: string;
  serviceIds?: string[];
};
const FIELD_LABEL = {
  title: "title", description: "description", customerImpact: "customer impact", warRoomUrl: "war room link",
  detectionSource: "detection source", rootCauseCategory: "root cause category",
} as const;

export async function updateIncident(ctx: Ctx, i: UpdateIncidentInput): Promise<Incident> {
  return inTx(ctx, async (c) => {
    const { incident, icId } = await lockIncident(c, i.incidentId, i.version);
    assertCan(c.actor, "respond");
    const incidentId = incident.id;
    const data: Prisma.IncidentUncheckedUpdateInput = {};
    if (i.title !== undefined) text(i.title, "title", "Enter a title.");
    if (i.warRoomUrl) {
      const url = httpUrl.safeParse(i.warRoomUrl.trim());
      if (!url.success) throw new ValidationError("Enter a valid link.", { warRoomUrl: url.error.issues[0].message });
    }
    for (const field of Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[]) {
      const to = i[field]?.trim();
      const from = incident[field] ?? "";
      if (to === undefined || to === from) continue;
      Object.assign(data, { [field]: to });
      await recordEvent(c, { incidentId, type: "incident.field_changed", payload: { field: FIELD_LABEL[field], from, to } });
    }
    if (i.startedAt && i.startedAt.getTime() !== incident.startedAt.getTime()) {
      assertCan(c.actor, "incident.command", { icId });
      if (i.startedAt > incident.startedAt)
        throw new ValidationError("The start time can only move earlier.", { startedAt: "The start time can only move earlier." });
      data.startedAt = i.startedAt;
      await recordEvent(c, {
        incidentId, type: "incident.start_time_changed", payload: { from: incident.startedAt.toISOString(), to: i.startedAt.toISOString() },
      });
    }
    if (i.serviceIds) {
      const ids = [...new Set(i.serviceIds)];
      if (!ids.length) throw new ValidationError("Choose at least one service.", { serviceIds: "Choose at least one service." });
      const before = await c.db.incidentService.findMany({ where: { incidentId }, include: { service: { select: { name: true } } } });
      const after = await c.db.service.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
      if (after.length !== ids.length) throw new ValidationError("A chosen service no longer exists.", { serviceIds: "A chosen service no longer exists." });
      const names = (list: string[]) => list.sort().join(", ");
      const [from, to] = [names(before.map((b) => b.service.name)), names(after.map((a) => a.name))];
      if (from !== to) {
        await c.db.incidentService.deleteMany({ where: { incidentId, serviceId: { notIn: ids } } });
        await c.db.incidentService.createMany({ data: ids.map((serviceId) => ({ incidentId, serviceId })), skipDuplicates: true });
        await recordEvent(c, { incidentId, type: "incident.field_changed", payload: { field: "services", from, to } });
      }
    }
    return save(c, incidentId, data);
  });
}

/** Soft delete, Admin only. The number is never reused. */
export async function deleteIncident(ctx: Ctx, incidentId: string): Promise<void> {
  assertCan(ctx.actor, "admin");
  await inTx(ctx, async (c) => {
    const { incident } = await lockIncident(c, incidentId);
    await cancelPages(c, { incidentId });
    await save(c, incidentId, { deletedAt: c.now(), nextUpdateDueAt: null });
    await recordAudit(c, { action: "incident.delete", entityType: "incident", entityId: incidentId, entityName: `INC-${incident.number} ${incident.title}` });
  });
}

export type { IncidentRoleType };
