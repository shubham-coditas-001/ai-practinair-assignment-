import { Prisma } from "@prisma/client";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { assertCan, can } from "@/server/auth/permissions";
import { getIncidentMetrics, type IncidentMetrics } from "@/server/metrics/service";
import { notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";
import { postmortemDueAt } from "./due";
import { ROOT_CAUSE_CATEGORIES, type Content, type SectionKey } from "./sections";
import { keyEvents, type TimelineLine } from "./timeline";

export const tabLink = (number: number) => `/incidents/${number}/postmortem`;

/** Creates the postmortem for a resolved SEV1/2, in the resolve transaction. Safe to repeat: an existing one returns to draft. */
export async function createForIncident(ctx: Ctx, i: { incidentId: string; ownerId: string; required?: boolean }): Promise<string> {
  return withSpan("postmortem.create", { "incident.id": i.incidentId }, () =>
    inTx(ctx, async (c) => {
      const incident = await c.db.incident.findUniqueOrThrow({ where: { id: i.incidentId }, include: { postmortem: true } });
      const existing = incident.postmortem;
      const ownerId = existing?.ownerId ?? i.ownerId;
      const owner = await c.db.user.findUniqueOrThrow({ where: { id: ownerId } });
      const dueAt = postmortemDueAt(incident.resolvedAt ?? c.now(), owner.timezone);
      const required = i.required ?? true;
      // Text written before a reopen is kept; the frozen facts are not, because the incident changed.
      const row = await c.db.postmortem.upsert({
        where: { incidentId: i.incidentId },
        create: { incidentId: i.incidentId, ownerId, dueAt, required, createdAt: c.now() },
        update: {
          status: "draft", dueAt, required, snapshot: Prisma.DbNull, publishedAt: null,
          dueSoonSentAt: null, overdueSentAt: null, version: { increment: 1 },
        },
      });
      if (!existing)
        await notify(c, {
          event: "postmortem.assigned",
          recipientIds: [ownerId],
          payload: { title: `Write the postmortem for INC-${incident.number}: ${incident.title}`, link: tabLink(incident.number), severity: incident.severity },
        });
      return row.id;
    }),
  );
}

/** Creates one on request for an incident that does not need it (SEV3/4). Left out of the due-date KPI. */
export async function requestPostmortem(ctx: UserCtx, incidentId: string): Promise<string> {
  assertCan(ctx.actor, "respond");
  return inTx(ctx, async (c) => {
    const incident = await c.db.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: { postmortem: { select: { id: true } }, roles: { where: { role: "IC" } } },
    });
    if (!incident) throw new NotFoundError("Incident not found.");
    if (incident.postmortem) return incident.postmortem.id;
    if (incident.status !== "resolved") throw new ConflictError("Resolve the incident before starting its postmortem.");
    const required = incident.severity === "SEV1" || incident.severity === "SEV2";
    return createForIncident(c, { incidentId, ownerId: incident.roles[0]?.userId ?? c.actor.id, required });
  });
}

/** Thrown when the section changed since the writer loaded it. Carries the stored text so that nobody loses theirs. */
export class SectionConflictError extends ConflictError {
  constructor(readonly current: string) {
    super("Someone else changed this section. Your text was not saved yet.", "section_conflict");
  }
}

/** Locks the postmortem row, so checks and writes cannot interleave with another editor. */
async function lock(c: Ctx, id: string) {
  await c.db.$queryRaw`SELECT id FROM postmortems WHERE id = ${id}::uuid FOR UPDATE`;
  const pm = await c.db.postmortem.findFirst({
    where: { id, incident: { deletedAt: null } },
    include: { incident: { select: { rootCauseCategory: true, roles: { select: { userId: true } } } } },
  });
  if (!pm) throw new NotFoundError("Postmortem not found.");
  return { ...pm, facts: { ownerId: pm.ownerId, participantIds: pm.incident.roles.map((r) => r.userId) } };
}
const assertOpen = (pm: { status: string }) => {
  if (pm.status === "published") throw new ConflictError("This postmortem is published. Reopen it to make changes.");
};
async function lockForEdit(c: UserCtx, id: string) {
  const pm = await lock(c, id);
  assertCan(c.actor, "postmortem.edit", pm.facts);
  assertOpen(pm);
  return pm;
}

/**
 * Saves one section. `base` is the text the writer started from: if the stored text differs, someone else saved first
 * and nothing is written. Edits to different sections never conflict.
 */
export async function updateSection(ctx: UserCtx, i: { postmortemId: string; section: SectionKey; text: string; base: string }): Promise<void> {
  await withSpan("postmortem.update_section", { "postmortem.id": i.postmortemId, section: i.section }, () =>
    inTx(ctx, async (c) => {
      const pm = await lockForEdit(c, i.postmortemId);
      const content = pm.content as Content;
      const current = content[i.section] ?? "";
      if (current === i.text) return;
      if (current !== i.base) throw new SectionConflictError(current);
      await c.db.postmortem.update({
        where: { id: pm.id },
        data: { content: { ...content, [i.section]: i.text }, version: { increment: 1 } },
      });
    }),
  );
}

/** The category lives on the incident, where repeat-incident tracking reads it. */
export async function setRootCauseCategory(ctx: UserCtx, i: { postmortemId: string; category: string }): Promise<void> {
  if (!ROOT_CAUSE_CATEGORIES.includes(i.category)) throw new ValidationError("Choose a category from the list.", { category: "Choose a category." });
  await inTx(ctx, async (c) => {
    const pm = await lockForEdit(c, i.postmortemId);
    const from = pm.incident.rootCauseCategory ?? "";
    if (from === i.category) return;
    await c.db.incident.update({ where: { id: pm.incidentId }, data: { rootCauseCategory: i.category } });
    await recordEvent(c, { incidentId: pm.incidentId, type: "incident.field_changed", payload: { field: "root cause category", from, to: i.category } });
  });
}

/** An empty reason removes the "no action needed" statement. */
export async function setNoAction(ctx: UserCtx, i: { postmortemId: string; reason: string }): Promise<void> {
  await inTx(ctx, async (c) => {
    const pm = await lockForEdit(c, i.postmortemId);
    await c.db.postmortem.update({ where: { id: pm.id }, data: { noActionReason: i.reason.trim() || null, version: { increment: 1 } } });
  });
}

export async function submitForReview(ctx: UserCtx, postmortemId: string): Promise<void> {
  await inTx(ctx, async (c) => {
    const pm = await lock(c, postmortemId);
    assertCan(c.actor, "postmortem.publish", pm.facts);
    if (pm.status !== "draft") throw new ConflictError("Only a draft can be sent for review.");
    await c.db.postmortem.update({ where: { id: pm.id }, data: { status: "in_review", version: { increment: 1 } } });
  });
}

export type Missing = { section: string; label: string };
export function missingToPublish(i: { content: Content; noActionReason: string | null; actionItems: number }): Missing[] {
  const has = (k: SectionKey) => !!i.content[k]?.trim();
  const out: Missing[] = [];
  if (!has("summary")) out.push({ section: "summary", label: "Summary" });
  if (!has("impactUsers") && !has("impactRevenue")) out.push({ section: "impact", label: "Impact" });
  if (!has("rootCause")) out.push({ section: "rootCause", label: "Root cause" });
  if (!i.actionItems && !i.noActionReason?.trim()) out.push({ section: "actionItems", label: "Action items" });
  return out;
}

export type Snapshot = { timeline: TimelineLine[]; metrics: IncidentMetrics; durationMs: number | null };

async function liveFacts(c: Ctx, incidentId: string): Promise<Snapshot> {
  const i = await c.db.incident.findUniqueOrThrow({ where: { id: incidentId }, select: { startedAt: true, resolvedAt: true } });
  return {
    timeline: await keyEvents(c, incidentId),
    metrics: await getIncidentMetrics(c, incidentId),
    durationMs: i.resolvedAt ? Math.max(0, i.resolvedAt.getTime() - i.startedAt.getTime()) : null,
  };
}

/** Freezes the timeline and metrics, so later data changes do not rewrite a published document. */
export async function publish(ctx: UserCtx, postmortemId: string): Promise<void> {
  await withSpan("postmortem.publish", { "postmortem.id": postmortemId }, () =>
    inTx(ctx, async (c) => {
      const pm = await lock(c, postmortemId);
      assertCan(c.actor, "postmortem.publish", pm.facts);
      if (pm.status === "published") return;
      if (pm.status !== "in_review") throw new ConflictError("Request a review before publishing.");
      const actionItems = await c.db.task.count({ where: { incidentId: pm.incidentId, isFollowUp: true, deletedAt: null } });
      const missing = missingToPublish({ content: pm.content as Content, noActionReason: pm.noActionReason, actionItems });
      if (missing.length)
        throw new ValidationError(
          `Complete these sections first: ${missing.map((m) => m.label).join(", ")}.`,
          Object.fromEntries(missing.map((m) => [m.section, `${m.label} is required.`])),
        );
      await c.db.postmortem.update({
        where: { id: pm.id },
        data: {
          status: "published", snapshot: await liveFacts(c, pm.incidentId), version: { increment: 1 },
          // The first publish time is kept: correcting a typo later does not make it late.
          publishedAt: pm.publishedAt ?? c.now(),
        },
      });
    }),
  );
}

/** Back to draft, from review or from published. */
export async function reopen(ctx: UserCtx, postmortemId: string): Promise<void> {
  await inTx(ctx, async (c) => {
    const pm = await lock(c, postmortemId);
    assertCan(c.actor, "postmortem.publish", pm.facts);
    if (pm.status === "draft") return;
    await c.db.postmortem.update({ where: { id: pm.id }, data: { status: "draft", snapshot: Prisma.DbNull, version: { increment: 1 } } });
  });
}

export async function addComment(ctx: UserCtx, i: { postmortemId: string; section: string; body: string }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await inTx(ctx, async (c) => {
    assertOpen(await lock(c, i.postmortemId));
    await c.db.postmortemComment.create({
      data: { postmortemId: i.postmortemId, section: i.section, body: i.body, authorId: c.actor.id, createdAt: c.now() },
    });
  });
}

export async function resolveComment(ctx: UserCtx, i: { commentId: string; resolved: boolean }): Promise<void> {
  assertCan(ctx.actor, "respond");
  const { count } = await ctx.db.postmortemComment.updateMany({
    where: { id: i.commentId, postmortem: { incident: { deletedAt: null } } },
    data: { resolvedAt: i.resolved ? ctx.now() : null },
  });
  if (!count) throw new NotFoundError("Comment not found.");
}

/** Everything the postmortem screen and the export need. Null when there is none. */
export async function getPostmortem(ctx: UserCtx, where: { incidentId: string } | { id: string }) {
  assertCan(ctx.actor, "view");
  const pm = await ctx.db.postmortem.findFirst({
    where: { ...where, incident: { deletedAt: null } },
    include: {
      owner: { select: { name: true } },
      comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
      incident: {
        select: {
          number: true, title: true, severity: true, rootCauseCategory: true,
          roles: { select: { userId: true } },
          tasks: {
            where: { isFollowUp: true, deletedAt: null }, orderBy: { createdAt: "asc" },
            select: { id: true, title: true, status: true, dueAt: true, externalUrl: true, owner: { select: { name: true } } },
          },
        },
      },
    },
  });
  if (!pm) return null;
  const roles = { ownerId: pm.ownerId, participantIds: pm.incident.roles.map((r) => r.userId) };
  const content = pm.content as Content;
  const frozen = pm.status === "published" ? (pm.snapshot as Snapshot | null) : null;
  return {
    ...pm,
    content,
    facts: frozen ?? (await liveFacts(ctx, pm.incidentId)),
    missing: missingToPublish({ content, noActionReason: pm.noActionReason, actionItems: pm.incident.tasks.length }),
    overdue: pm.status !== "published" && pm.dueAt < ctx.now(),
    canEdit: pm.status !== "published" && can(ctx.actor, "postmortem.edit", roles),
    canPublish: can(ctx.actor, "postmortem.publish", roles),
    canComment: pm.status !== "published" && can(ctx.actor, "respond"),
  };
}
export type PostmortemView = NonNullable<Awaited<ReturnType<typeof getPostmortem>>>;

export const POSTMORTEM_FILTERS = ["open", "draft", "in_review", "published", "all"] as const;
export type PostmortemFilter = (typeof POSTMORTEM_FILTERS)[number];

/** Soonest due first; published ones newest first. */
export async function listPostmortems(ctx: UserCtx, i: { filter: PostmortemFilter; mine?: boolean; page?: number; pageSize?: number }) {
  assertCan(ctx.actor, "view");
  const { filter, mine, page = 1, pageSize = 50 } = i;
  const where: Prisma.PostmortemWhereInput = {
    incident: { deletedAt: null },
    ...(filter === "open" ? { status: { not: "published" } } : filter === "all" ? {} : { status: filter }),
    ...(mine ? { ownerId: ctx.actor.id } : {}),
  };
  const [total, rows] = await Promise.all([
    ctx.db.postmortem.count({ where }),
    ctx.db.postmortem.findMany({
      where, orderBy: [{ dueAt: filter === "published" ? "desc" : "asc" }, { id: "asc" }], take: pageSize, skip: (page - 1) * pageSize,
      select: {
        id: true, status: true, dueAt: true,
        owner: { select: { name: true } },
        incident: {
          select: {
            number: true, title: true, severity: true,
            _count: { select: { tasks: { where: { isFollowUp: true, deletedAt: null, status: { not: "done" } } } } },
          },
        },
      },
    }),
  ]);
  return {
    total,
    rows: rows.map((r) => ({ ...r, openActions: r.incident._count.tasks, overdue: r.status !== "published" && r.dueAt < ctx.now() })),
  };
}
