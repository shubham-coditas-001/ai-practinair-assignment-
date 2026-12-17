import { randomUUID } from "node:crypto";
import { Prisma, type Page } from "@prisma/client";
import { type Actor, type Ctx, inTx } from "@/lib/ctx";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { enqueue } from "@/lib/jobs";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { onAcknowledged } from "@/server/incidents/service";
import { adminIds, notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";
import { resolveOnCall } from "./rotation";

/** D-10: how often the last level is paged again before Admins are told. */
export const MAX_REPEATS = 3;

export type OnCall = { user: { id: string; name: string; phone: string | null }; until: Date };

const rotationUser = { select: { id: true, name: true, phone: true, active: true } };
export const scheduleInclude = {
  layers: { include: { users: { include: { user: rotationUser }, orderBy: { position: "asc" } } }, orderBy: { startAt: "asc" } },
  overrides: { include: { user: rotationUser }, orderBy: { startsAt: "asc" } },
} satisfies Prisma.ScheduleInclude;

/** Who is on call for a team's schedule. Null when nobody is. */
export async function getOnCall(ctx: Ctx, teamId: string, at: Date): Promise<OnCall | null> {
  const schedules = await ctx.db.schedule.findMany({ where: { teamId }, include: scheduleInclude, orderBy: { createdAt: "asc" } });
  for (const s of schedules) {
    const r = resolveOnCall(s, at);
    if (r) return { user: { id: r.user.id, name: r.user.name, phone: r.user.phone }, until: r.until };
  }
  return null;
}

type Target = { alertId: string | null; incidentId: string | null };
type Chain = Target & { chainId: string; policyId: string };

const lockAlert = (c: Ctx, id: string) => c.db.$queryRaw`SELECT id FROM alerts WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
const lockIncident = (c: Ctx, id: string) => c.db.$queryRaw`SELECT id FROM incidents WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
/** Every transition of a chain takes this first. Statements after it see pages added by whoever held it before. */
const lockChain = (c: Ctx, chainId: string) => c.db.$queryRaw`SELECT id FROM pages WHERE chain_id = ${chainId}::uuid ORDER BY id FOR UPDATE`;

/** Locks alert, then incident, and returns the incident the target belongs to. Always in this order, to avoid deadlocks. */
async function lockTarget(c: Ctx, t: Target): Promise<string | null> {
  let incidentId = t.incidentId;
  if (t.alertId) {
    await lockAlert(c, t.alertId);
    incidentId ??= (await c.db.alert.findUnique({ where: { id: t.alertId }, select: { incidentId: true } }))?.incidentId ?? null;
  } else if (incidentId) {
    await c.db.$queryRaw`SELECT id FROM alerts WHERE incident_id = ${incidentId}::uuid AND status = 'triggered' ORDER BY id FOR NO KEY UPDATE`;
  }
  if (incidentId) await lockIncident(c, incidentId);
  return incidentId;
}

/** Text and links for notifications about a page. */
async function describe(c: Ctx, t: Target) {
  const alert = t.alertId ? await c.db.alert.findUnique({ where: { id: t.alertId }, include: { service: true, incident: true } }) : null;
  const incident = t.incidentId
    ? await c.db.incident.findUnique({ where: { id: t.incidentId }, include: { services: { include: { service: true }, take: 1 } } })
    : null;
  const inc = incident ?? alert?.incident ?? null;
  return {
    incidentId: inc?.id ?? null,
    resolved: inc ? inc.status === "resolved" || !!inc.deletedAt : alert?.status === "resolved",
    title: inc?.title ?? alert?.title ?? "Page",
    severity: inc?.severity ?? alert?.severity ?? "critical",
    service: alert?.service.name ?? incident?.services[0]?.service.name ?? "",
    link: inc ? `/incidents/${inc.number}` : `/alerts?alert=${t.alertId}`,
  };
}

async function createPage(c: Ctx, p: Chain & { userId: string; userName: string; level: number; repeat: number; timeoutMin: number }): Promise<Page> {
  const now = c.now();
  const page = await c.db.page.create({
    data: {
      chainId: p.chainId, alertId: p.alertId, incidentId: p.incidentId, policyId: p.policyId, userId: p.userId,
      level: p.level, repeat: p.repeat, sentAt: now, escalateAt: new Date(now.getTime() + p.timeoutMin * 60_000),
    },
  });
  const d = await describe(c, p);
  await enqueue(c, "page.escalate", { pageId: page.id }, { startAfter: page.escalateAt, retryLimit: 5, retryDelay: 5 });
  await notify(c, {
    event: "page", recipientIds: [p.userId],
    payload: { title: d.title, link: d.link, severity: d.severity, service: d.service, pageId: page.id },
  });
  if (d.incidentId)
    await recordEvent(c, { incidentId: d.incidentId, type: "page.sent", payload: { pageId: page.id, user: p.userName, level: p.level, repeat: p.repeat } });
  return page;
}

/** Pages the first reachable target at or after fromLevel. Returns null when the chain is exhausted. */
async function pageFrom(c: Ctx, chain: Chain, fromLevel: number, repeat = 0): Promise<Page | null> {
  const levels = await c.db.escalationLevel.findMany({
    where: { policyId: chain.policyId, level: { gte: fromLevel } }, orderBy: { level: "asc" }, include: { schedule: { include: scheduleInclude } },
  });
  for (const l of levels) {
    const user =
      l.targetType === "schedule"
        ? l.schedule && resolveOnCall(l.schedule, c.now())?.user
        : l.userId && (await c.db.user.findFirst({ where: { id: l.userId, active: true }, select: { id: true, name: true } }));
    if (user)
      return createPage(c, { ...chain, userId: user.id, userName: user.name, level: l.level, repeat: l.level === fromLevel ? repeat : 0, timeoutMin: l.timeoutMin });
    const d = await describe(c, chain);
    await notify(c, {
      event: "escalation.exhausted", recipientIds: await adminIds(c),
      payload: { title: `Nobody on call at level ${l.level}: ${d.title}`, body: "The page went to the next level.", link: d.link, severity: d.severity, service: d.service },
    });
    if (d.incidentId)
      await recordEvent(c, { incidentId: d.incidentId, type: "page.escalated", payload: { pageId: chain.chainId, user: "Nobody", level: l.level, reason: "nobody_on_call" } });
  }
  const d = await describe(c, chain);
  await notify(c, {
    event: "escalation.exhausted", recipientIds: await adminIds(c),
    payload: { title: `Escalation exhausted: ${d.title}`, body: "Nobody acknowledged this page.", link: d.link, severity: d.severity, service: d.service },
  });
  if (d.incidentId) await recordEvent(c, { incidentId: d.incidentId, type: "page.exhausted", payload: { level: levels.at(-1)?.level ?? Math.max(1, fromLevel) } });
  return null;
}

/** Pages of an alert or incident, counting an incident's alerts. */
const belongsTo = (alertId: string | null | undefined, incidentId: string | null | undefined): Prisma.PageWhereInput => ({
  OR: [...(alertId ? [{ alertId }] : []), ...(incidentId ? [{ incidentId }, { alert: { incidentId } }] : [])],
});

/** Starts a chain at level 1. Does nothing if a chain for this alert or incident is already active. */
export async function startPaging(ctx: Ctx, i: { alertId?: string; incidentId?: string; policyId: string }): Promise<void> {
  if (!i.alertId && !i.incidentId) throw new ConflictError("A page needs an alert or an incident.");
  await withSpan("oncall.startPaging", { "policy.id": i.policyId }, () =>
    inTx(ctx, async (c) => {
      const target = { alertId: i.alertId ?? null, incidentId: i.incidentId ?? null };
      const incidentId = await lockTarget(c, target); // serialises concurrent starts
      if ((await describe(c, target)).resolved) return;
      if (await c.db.page.count({ where: { status: "sent", ...belongsTo(i.alertId, incidentId) } })) return;
      await pageFrom(c, { ...target, chainId: randomUUID(), policyId: i.policyId }, 1);
    }),
  );
}

/** Pages one team's on-call user for an incident, outside the main chain. Returns the user id, or null when nobody is on call. */
export async function pageTeam(ctx: Ctx, i: { incidentId: string; teamId: string }): Promise<string | null> {
  assertCan(ctx.actor, "respond");
  return inTx(ctx, async (c) => {
    await lockIncident(c, i.incidentId);
    const onCall = await getOnCall(c, i.teamId, c.now());
    if (!onCall) return null;
    const already = await c.db.page.count({ where: { incidentId: i.incidentId, userId: onCall.user.id, status: "sent" } });
    if (already) return onCall.user.id;
    // If the team does not answer, its own policy takes over from the level that targets its schedule.
    const own = await c.db.escalationPolicy.findFirst({
      where: { services: { some: { teamId: i.teamId, archivedAt: null } } },
      include: { levels: { include: { schedule: true }, orderBy: { level: "asc" } } },
    });
    const policy = own ?? (await c.db.escalationPolicy.findFirst({
      where: { services: { some: { incidents: { some: { incidentId: i.incidentId } } } } },
      include: { levels: { include: { schedule: true }, orderBy: { level: "asc" } } },
    }));
    if (!policy) throw new ConflictError("This team has no escalation policy. Assign one to a service first.");
    const level = own?.levels.find((l) => l.schedule?.teamId === i.teamId) ?? policy.levels[0];
    await createPage(c, {
      chainId: randomUUID(), alertId: null, incidentId: i.incidentId, policyId: policy.id, userId: onCall.user.id, userName: onCall.user.name,
      level: level?.level ?? 1, repeat: 0, timeoutMin: level?.timeoutMin ?? 5,
    });
    return onCall.user.id;
  });
}

/** The acknowledging user as actor, so history names them even when they used an email link. */
async function asUser<C extends Ctx>(c: C, userId: string): Promise<Ctx & { actor: Actor }> {
  if (c.actor && c.actor.id !== userId) throw new ForbiddenError("You can only acknowledge as yourself.");
  const actor = await c.db.user.findFirst({ where: { id: userId, active: true }, select: { id: true, name: true, email: true, role: true, timezone: true } });
  if (!actor) throw new ForbiddenError("This account is not active.");
  return { ...c, actor };
}

/** Idempotent. Acks the chain and its alert, then calls incidents.onAcknowledged. byUserId supports email links. */
export async function ackPage(ctx: Ctx, i: { pageId: string; byUserId: string }): Promise<Page> {
  assertCan(ctx.actor, "respond");
  return withSpan("oncall.ackPage", { "page.id": i.pageId }, () =>
    inTx(ctx, async (c0) => {
      const c = await asUser(c0, i.byUserId);
      const ref = await c.db.page.findUnique({ where: { id: i.pageId } });
      if (!ref) throw new NotFoundError("This page does not exist.");
      const incidentId = await lockTarget(c, ref);
      await lockChain(c, ref.chainId);
      const chain = await c.db.page.findMany({ where: { chainId: ref.chainId }, orderBy: { sentAt: "asc" } });
      const acked = chain.find((p) => p.status === "acknowledged");
      if (acked) return acked;
      const page = chain.find((p) => p.id === ref.id)!;
      // An old link still stops a chain that moved on, and an exhausted chain can still be answered.
      const target = chain.find((p) => p.status === "sent") ?? page;
      if (target.status === "cancelled") return target;
      const data = { ackedAt: c.now(), ackedById: i.byUserId };
      const result = await c.db.page.update({ where: { id: target.id }, data: { status: "acknowledged", ...data } });
      await c.db.alert.updateMany({
        where: { status: "triggered", ...(ref.alertId ? { id: ref.alertId } : { incidentId: ref.incidentId! }) },
        data: { status: "acked", ...data },
      });
      if (incidentId) {
        await recordEvent(c, { incidentId, type: "page.acknowledged", payload: { pageId: result.id, user: c.actor.name } });
        await onAcknowledged(c, { incidentId, userId: i.byUserId });
      }
      return result;
    }),
  );
}

/** Acknowledges an alert without needing a page id; acks its active chain if there is one. */
export async function ackAlert(ctx: Ctx, i: { alertId: string; byUserId: string }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await inTx(ctx, async (c0) => {
    const c = await asUser(c0, i.byUserId);
    const incidentId = await lockTarget(c, { alertId: i.alertId, incidentId: null });
    const alert = await c.db.alert.findUnique({ where: { id: i.alertId } });
    if (!alert) throw new NotFoundError("This alert does not exist.");
    if (alert.status === "resolved") throw new ConflictError("This alert is already resolved.");
    const page = await c.db.page.findFirst({ where: { status: "sent", ...belongsTo(alert.id, incidentId) }, orderBy: [{ alertId: { sort: "asc", nulls: "last" } }, { sentAt: "asc" }] });
    if (page) await ackPage(c, { pageId: page.id, byUserId: i.byUserId });
    const { count } = await c.db.alert.updateMany({ where: { id: alert.id, status: "triggered" }, data: { status: "acked", ackedAt: c.now(), ackedById: i.byUserId } });
    if (!page && count && incidentId) await onAcknowledged(c, { incidentId, userId: i.byUserId });
  });
}

/** Moves an unanswered page on. A timeout that is early, late or repeated does nothing. */
export async function escalatePage(ctx: Ctx, i: { pageId: string; reason: "timeout" | "manual" }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await withSpan("oncall.escalatePage", { "page.id": i.pageId, reason: i.reason }, () =>
    inTx(ctx, async (c) => {
      const ref = await c.db.page.findUnique({ where: { id: i.pageId } });
      if (!ref) {
        if (i.reason === "timeout") return;
        throw new NotFoundError("This page does not exist.");
      }
      await lockTarget(c, ref);
      await lockChain(c, ref.chainId);
      const page = await c.db.page.findUniqueOrThrow({ where: { id: ref.id }, include: { user: { select: { name: true } } } });
      if (page.status !== "sent") {
        if (i.reason === "timeout") return;
        throw new ConflictError("This page was already answered or escalated.");
      }
      // One second of tolerance for clock skew between the app and the database.
      if (i.reason === "timeout" && page.escalateAt.getTime() > c.now().getTime() + 1000) return;
      const d = await describe(c, page);
      if (d.resolved) {
        await c.db.page.update({ where: { id: page.id }, data: { status: "cancelled" } });
        return;
      }
      await c.db.page.update({ where: { id: page.id }, data: { status: "escalated" } });
      if (d.incidentId)
        await recordEvent(c, { incidentId: d.incidentId, type: "page.escalated", payload: { pageId: page.id, user: page.user.name, level: page.level, reason: i.reason } });
      const chain = { chainId: page.chainId, alertId: page.alertId, incidentId: page.incidentId, policyId: page.policyId };
      const levels = await c.db.escalationLevel.findMany({ where: { policyId: page.policyId }, orderBy: { level: "asc" } });
      const next = levels.find((l) => l.level > page.level);
      if (next) return void (await pageFrom(c, chain, next.level));
      const last = levels.at(-1)?.level ?? page.level;
      const sent = await c.db.page.aggregate({ where: { chainId: page.chainId, level: last }, _max: { repeat: true } });
      const repeat = (sent._max.repeat ?? -1) + 1;
      // Level last + 1 does not exist, so pageFrom reports exhaustion.
      await pageFrom(c, chain, repeat <= MAX_REPEATS ? last : last + 1, repeat <= MAX_REPEATS ? repeat : 0);
    }),
  );
}

/** Cancels unanswered pages when the alert or incident resolves. */
export async function cancelPages(ctx: Ctx, i: { alertId?: string; incidentId?: string }): Promise<void> {
  if (!i.alertId && !i.incidentId) return;
  await inTx(ctx, async (c) => {
    // Not filtered by status: a concurrent escalation may be replacing the active page right now.
    const chains = await c.db.page.findMany({ where: belongsTo(i.alertId, i.incidentId), distinct: ["chainId"], select: { chainId: true }, orderBy: { chainId: "asc" } });
    for (const { chainId } of chains) {
      await lockChain(c, chainId);
      await c.db.page.updateMany({ where: { chainId, status: "sent" }, data: { status: "cancelled" } });
    }
  });
}

export type ActivePage = {
  id: string; title: string; severity: string; service: string; link: string; level: number; sentAt: string; escalateAt: string;
  /** Who is paged if this is not answered. */
  next: string;
};
/** The signed-in user's unanswered pages, oldest first. */
export async function listActivePages(ctx: Ctx & { actor: Actor }): Promise<ActivePage[]> {
  const pages = await ctx.db.page.findMany({ where: { userId: ctx.actor.id, status: "sent" }, orderBy: { sentAt: "asc" } });
  return Promise.all(
    pages.map(async (p) => {
      const [d, levels] = await Promise.all([
        describe(ctx, p),
        ctx.db.escalationLevel.findMany({ where: { policyId: p.policyId }, orderBy: { level: "asc" }, include: { schedule: { include: scheduleInclude } } }),
      ]);
      const l = levels.find((x) => x.level > p.level) ?? levels.at(-1);
      const name = l?.schedule
        ? resolveOnCall(l.schedule, ctx.now())?.user.name
        : l?.userId && (await ctx.db.user.findUnique({ where: { id: l.userId }, select: { name: true } }))?.name;
      return {
        id: p.id, title: d.title, severity: d.severity, service: d.service, link: d.link, level: p.level,
        sentAt: p.sentAt.toISOString(), escalateAt: p.escalateAt.toISOString(), next: name || "the next level",
      };
    }),
  );
}

export type PageView = { page: Page; title: string; severity: string; service: string; link: string; ackedBy: string | null; ackedAt: Date | null; state: "open" | "acknowledged" | "cancelled" };
/** Read-only view for the public ack page. */
export async function getPageView(ctx: Ctx, pageId: string): Promise<PageView | null> {
  const page = await ctx.db.page.findUnique({ where: { id: pageId } });
  if (!page) return null;
  const chain = await ctx.db.page.findMany({ where: { chainId: page.chainId } });
  const acked = chain.find((p) => p.status === "acknowledged");
  const ackedBy = acked?.ackedById ? await ctx.db.user.findUnique({ where: { id: acked.ackedById }, select: { name: true } }) : null;
  const d = await describe(ctx, page);
  const state = acked ? "acknowledged" : d.resolved || chain.some((p) => p.status === "cancelled") ? "cancelled" : "open";
  return { page, title: d.title, severity: d.severity, service: d.service, link: d.link, ackedBy: ackedBy?.name ?? null, ackedAt: acked?.ackedAt ?? null, state };
}
