import type { Audience, IncidentStatus, StatusUpdate } from "@prisma/client";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { getServiceHealth, type Health } from "@/server/catalog/service";
import { nextUpdateDue } from "@/server/incidents/cadence";
import { changeStatus, loadIncident } from "@/server/incidents/service";
import { notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";
import { placeholdersIn, STARTER_TEMPLATES, type Template } from "./templates";

export { renderTemplate } from "./templates";

const MAX_BODY = 5000;

export type PublishInput = {
  incidentId: string;
  audience: Audience;
  body: string;
  /** Changes the incident status in the same transaction, under the user's own permission. */
  changeStatusTo?: IncidentStatus;
  reason?: string;
  summary?: string;
  aiGenerated?: boolean;
};

const invalidBody = (message: string) => new ValidationError(message, { body: message });

/** Published updates are final: there is no edit or delete. */
export async function publishUpdate(ctx: UserCtx, input: PublishInput): Promise<StatusUpdate> {
  return withSpan("comms.publishUpdate", { "incident.id": input.incidentId, audience: input.audience }, () =>
    inTx(ctx, async (c) => {
      // Serialises with resolve and severity changes, which also move the next due time.
      await c.db.$queryRaw`SELECT id FROM incidents WHERE id = ${input.incidentId}::uuid FOR UPDATE`;
      const access = await loadIncident(c, input.incidentId);
      assertCan(c.actor, "update.publish", access);

      const body = input.body.trim();
      if (!body) throw invalidBody("Write an update first.");
      if (body.length > MAX_BODY) throw invalidBody(`Use at most ${MAX_BODY} characters.`);
      const missing = placeholdersIn(body);
      if (missing.length) throw invalidBody(`Fill in: ${missing.join(", ")}.`);

      let incident = access.incident;
      if (input.changeStatusTo && input.changeStatusTo !== incident.status)
        incident = await changeStatus(c, { incidentId: incident.id, to: input.changeStatusTo, reason: input.reason, summary: input.summary });

      const at = c.now();
      const update = await c.db.statusUpdate.create({
        data: {
          incidentId: incident.id, audience: input.audience, status: incident.status, body,
          authorId: c.actor.id, aiGenerated: input.aiGenerated ?? false, publishedAt: at,
        },
      });
      await c.db.incident.update({
        where: { id: incident.id },
        data: { nextUpdateDueAt: incident.status === "resolved" ? null : nextUpdateDue(incident.severity, at), remindedForDueAt: null },
      });
      await recordEvent(c, {
        incidentId: incident.id, type: "update.published", occurredAt: at,
        payload: { updateId: update.id, audience: update.audience, body },
      });

      const recipientIds = await subscriberIds(c, incident.id, input.audience);
      if (recipientIds.length)
        await notify(c, {
          event: "update.published",
          recipientIds,
          payload: {
            title: `Update on INC-${incident.number}: ${incident.title}`, link: `/incidents/${incident.number}/updates`,
            body, severity: incident.severity,
          },
        });
      return update;
    }),
  );
}

/** Active users subscribed to the incident or to a service it affects now, each once. */
export async function subscriberIds(ctx: Ctx, incidentId: string, audience: Audience): Promise<string[]> {
  const rows = await ctx.db.subscription.findMany({
    where: {
      OR: [{ incidentId }, { service: { incidents: { some: { incidentId } } } }],
      user: { active: true, ...(audience === "internal" && { role: { not: "VIEWER" } }) },
    },
    distinct: ["userId"],
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** Newest first. Viewers never receive internal updates. */
export async function listUpdates(ctx: UserCtx, incidentId: string, take?: number) {
  assertCan(ctx.actor, "view");
  return ctx.db.statusUpdate.findMany({
    where: { incidentId, ...(ctx.actor.role === "VIEWER" && { audience: { not: "internal" as const } }) },
    orderBy: { publishedAt: "desc" },
    take,
    include: { author: { select: { name: true } } },
  });
}

export async function listTemplates(ctx: Ctx): Promise<Template[]> {
  const stored = await ctx.db.updateTemplate.findMany({
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, name: true, status: true, audience: true, body: true },
  });
  return [...stored, ...STARTER_TEMPLATES.filter((t) => !stored.some((s) => s.status === t.status))];
}

export type SubscriptionTarget = { incidentId: string; serviceId?: undefined } | { serviceId: string; incidentId?: undefined };

/** Safe to repeat. */
export async function subscribe(ctx: UserCtx, target: SubscriptionTarget): Promise<void> {
  assertCan(ctx.actor, "subscribe");
  if (target.incidentId) await loadIncident(ctx, target.incidentId);
  else if (!(await ctx.db.service.findFirst({ where: { id: target.serviceId, archivedAt: null }, select: { id: true } })))
    throw new NotFoundError("Service not found.");
  await ctx.db.subscription.createMany({ data: [{ userId: ctx.actor.id, ...target }], skipDuplicates: true });
}

export async function unsubscribe(ctx: UserCtx, target: SubscriptionTarget): Promise<void> {
  assertCan(ctx.actor, "subscribe");
  await ctx.db.subscription.deleteMany({ where: { userId: ctx.actor.id, ...target } });
}

export async function isSubscribed(ctx: UserCtx, target: SubscriptionTarget): Promise<boolean> {
  return (await ctx.db.subscription.count({ where: { userId: ctx.actor.id, ...target } })) > 0;
}

export type PublicIncident = {
  key: string;
  title: string;
  status: IncidentStatus;
  updates: { id: string; status: IncidentStatus; body: string; publishedAt: string }[];
};
export type PublicStatus = {
  allOperational: boolean;
  services: { name: string; health: Health }[];
  active: PublicIncident[];
  recent: PublicIncident[];
  generatedAt: string;
};

/**
 * Data for /status. Selects only public updates and display names of customer-facing services:
 * no titles, people, alerts, keys or incident IDs. Dates are strings because the result is cached as JSON.
 */
export async function getPublicStatus(ctx: Ctx): Promise<PublicStatus> {
  const since = new Date(ctx.now().getTime() - 14 * 86_400_000);
  const [services, incidents] = await Promise.all([
    ctx.db.service.findMany({ where: { customerFacing: true, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ctx.db.incident.findMany({
      where: {
        deletedAt: null,
        statusUpdates: { some: { audience: "public" } },
        OR: [{ status: { not: "resolved" } }, { resolvedAt: { gte: since } }],
      },
      orderBy: { declaredAt: "desc" },
      select: {
        status: true,
        services: { where: { service: { customerFacing: true } }, select: { service: { select: { name: true } } } },
        statusUpdates: {
          where: { audience: "public" },
          orderBy: { publishedAt: "desc" },
          select: { id: true, status: true, body: true, publishedAt: true },
        },
      },
    }),
  ]);
  const health = await getServiceHealth(ctx, services.map((s) => s.id));
  const list = services.map((s) => ({ name: s.name, health: health.get(s.id) ?? ("operational" as const) }));
  const active: PublicIncident[] = [];
  const recent: PublicIncident[] = [];
  for (const i of incidents) {
    const latest = i.statusUpdates[0]!;
    const over = i.status === "resolved";
    const names = i.services.map((s) => s.service.name).sort();
    (over ? recent : active).push({
      key: latest.id,
      title: names.length ? `Problem with ${names.join(", ")}` : "Service problem",
      // What the public was told, unless it is over.
      status: over ? "resolved" : latest.status,
      updates: i.statusUpdates.map((u) => ({ ...u, publishedAt: u.publishedAt.toISOString() })),
    });
  }
  return {
    allOperational: active.length === 0 && list.every((s) => s.health === "operational"),
    services: list, active, recent,
    generatedAt: ctx.now().toISOString(),
  };
}
