import { Prisma, type Decision, type Task, type TaskStatus } from "@prisma/client";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { emitHint } from "@/lib/realtime";
import { withSpan } from "@/lib/telemetry";
import { assertCan } from "@/server/auth/permissions";
import { notify } from "@/server/notifications/service";
import { recordEvent } from "@/server/timeline/service";

const ASSIGNABLE = { active: true, role: { in: ["RESPONDER", "ADMIN"] } } satisfies Prisma.UserWhereInput;

/** People who can own work: active Responders and Admins. */
export function listAssignableUsers(ctx: Ctx) {
  return ctx.db.user.findMany({ where: ASSIGNABLE, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

async function requireOwner(ctx: Ctx, id: string) {
  const owner = await ctx.db.user.findFirst({ where: { id, ...ASSIGNABLE }, select: { id: true, name: true } });
  if (!owner) throw new ValidationError("The owner must be an active Responder or Admin.", { ownerId: "Pick an active Responder or Admin." });
  return owner;
}

async function requireIncident(ctx: Ctx, id: string) {
  const incident = await ctx.db.incident.findFirst({ where: { id, deletedAt: null }, select: { id: true, number: true, severity: true } });
  if (!incident) throw new NotFoundError("Incident not found.");
  return incident;
}

/** Locks the row, so concurrent changes are recorded one after the other with the right "from". */
async function lockTask(ctx: Ctx, id: string) {
  await ctx.db.$queryRaw`SELECT id FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
  const task = await ctx.db.task.findFirst({ where: { id, deletedAt: null }, include: { incident: { select: { number: true, severity: true } } } });
  if (!task) throw new NotFoundError("Task not found.");
  return task;
}

/** Tells a new owner. People who assign work to themselves are not notified. */
async function notifyOwner(ctx: Ctx, ownerId: string, title: string, incident: { number: number; severity: string }) {
  if (ownerId === ctx.actor?.id) return;
  await notify(ctx, {
    event: "task.assigned",
    recipientIds: [ownerId],
    payload: { title: `Task assigned: ${title}`, body: `INC-${incident.number}`, link: `/incidents/${incident.number}/tasks`, severity: incident.severity },
  });
}

const followUpNeedsDate = () => new ValidationError("A follow-up needs a due date.", { dueAt: "Pick a due date." });

export type CreateTaskInput = { incidentId: string; title: string; ownerId?: string; dueAt?: Date | null; isFollowUp?: boolean; externalUrl?: string | null };

/** The creator owns the task unless another owner is given. */
export async function createTask(ctx: Ctx, i: CreateTaskInput): Promise<Task> {
  assertCan(ctx.actor, "respond");
  return withSpan("tasks.create", { "incident.id": i.incidentId }, () =>
    inTx(ctx, async (c) => {
      const title = i.title.trim();
      if (!title) throw new ValidationError("A task needs a title.", { title: "Enter a title." });
      if (i.isFollowUp && !i.dueAt) throw followUpNeedsDate();
      const ownerId = i.ownerId ?? c.actor?.id;
      if (!ownerId) throw new ValidationError("A task needs an owner.", { ownerId: "Pick an owner." });
      const incident = await requireIncident(c, i.incidentId);
      const owner = await requireOwner(c, ownerId);
      const task = await c.db.task.create({
        data: {
          incidentId: incident.id, title, ownerId: owner.id, dueAt: i.dueAt, isFollowUp: i.isFollowUp ?? false,
          externalUrl: i.externalUrl || null, createdAt: c.now(),
        },
      });
      await recordEvent(c, { incidentId: incident.id, type: "task.created", payload: { taskId: task.id, title, owner: owner.name, followUp: task.isFollowUp } });
      await notifyOwner(c, owner.id, title, incident);
      return task;
    }),
  );
}

/** Omitted fields stay unchanged. The owner can be changed but never cleared. */
export async function updateTask(
  ctx: Ctx,
  i: { taskId: string; title?: string; ownerId?: string; dueAt?: Date | null; externalUrl?: string | null },
): Promise<Task> {
  assertCan(ctx.actor, "respond");
  return withSpan("tasks.update", { "task.id": i.taskId }, () =>
    inTx(ctx, async (c) => {
      const task = await lockTask(c, i.taskId);
      const title = i.title?.trim() ?? task.title;
      if (!title) throw new ValidationError("A task needs a title.", { title: "Enter a title." });
      if (i.ownerId === null || i.ownerId === "") throw new ValidationError("A task needs an owner.", { ownerId: "Pick an owner." });
      if (task.isFollowUp && i.dueAt === null) throw followUpNeedsDate();
      const newOwner = i.ownerId && i.ownerId !== task.ownerId ? await requireOwner(c, i.ownerId) : null;
      const updated = await c.db.task.update({
        where: { id: task.id },
        data: { title, ownerId: newOwner?.id, dueAt: i.dueAt, externalUrl: i.externalUrl === undefined ? undefined : i.externalUrl || null },
      });
      if (newOwner) {
        await recordEvent(c, { incidentId: task.incidentId, type: "task.assigned", payload: { taskId: task.id, title, owner: newOwner.name } });
        await notifyOwner(c, newOwner.id, title, task.incident);
      } else await emitHint(c.db, { incidentId: task.incidentId, type: "task.updated" });
      return updated;
    }),
  );
}

/** Setting the status it already has does nothing, so a double click writes one entry. */
export async function setTaskStatus(ctx: Ctx, i: { taskId: string; status: TaskStatus }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await withSpan("tasks.set_status", { "task.id": i.taskId }, () =>
    inTx(ctx, async (c) => {
      const task = await lockTask(c, i.taskId);
      if (task.status === i.status) return;
      await c.db.task.update({ where: { id: task.id }, data: { status: i.status, completedAt: i.status === "done" ? c.now() : null } });
      await recordEvent(c, { incidentId: task.incidentId, type: "task.status_changed", payload: { taskId: task.id, title: task.title, from: task.status, to: i.status } });
    }),
  );
}

export async function deleteTask(ctx: Ctx, i: { taskId: string }): Promise<void> {
  assertCan(ctx.actor, "respond");
  await withSpan("tasks.delete", { "task.id": i.taskId }, () =>
    inTx(ctx, async (c) => {
      const task = await lockTask(c, i.taskId);
      await c.db.task.update({ where: { id: task.id }, data: { deletedAt: c.now() } });
      await recordEvent(c, { incidentId: task.incidentId, type: "task.deleted", payload: { taskId: task.id, title: task.title } });
    }),
  );
}

/** Turns open tasks into follow-ups with a due date. Called while resolving. */
export async function convertToFollowUps(ctx: Ctx, i: { incidentId: string; taskIds: string[]; dueAt: Date }): Promise<void> {
  assertCan(ctx.actor, "respond");
  if (!i.taskIds.length) return;
  if (!i.dueAt) throw followUpNeedsDate();
  await withSpan("tasks.convert", { "incident.id": i.incidentId, "task.count": i.taskIds.length }, () =>
    inTx(ctx, async (c) => {
      const ids = [...new Set(i.taskIds)];
      await c.db.$queryRaw`SELECT id FROM tasks WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const tasks = await c.db.task.findMany({ where: { id: { in: ids }, incidentId: i.incidentId } });
      if (tasks.length !== ids.length) throw new ValidationError("A selected task does not belong to this incident.");
      // Finished or deleted in the meantime, or already a follow-up: nothing left to convert.
      const open = tasks.filter((t) => t.status !== "done" && !t.deletedAt && !t.isFollowUp);
      await c.db.task.updateMany({ where: { id: { in: open.map((t) => t.id) } }, data: { isFollowUp: true, dueAt: i.dueAt } });
      for (const t of open)
        await recordEvent(c, { incidentId: i.incidentId, type: "incident.field_changed", payload: { field: `task "${t.title}"`, from: "task", to: "follow-up" } });
    }),
  );
}

/** Decisions are never edited: a correction is a new decision that replaces the old one. */
export async function logDecision(ctx: UserCtx, i: { incidentId: string; decision: string; rationale: string; supersedesId?: string }): Promise<Decision> {
  assertCan(ctx.actor, "respond");
  return withSpan("decisions.log", { "incident.id": i.incidentId }, () =>
    inTx(ctx, async (c) => {
      const decision = i.decision.trim();
      const rationale = i.rationale.trim();
      if (!decision || !rationale)
        throw new ValidationError("A decision needs what and why.", { ...(!decision && { decision: "Enter the decision." }), ...(!rationale && { rationale: "Enter the reason." }) });
      await requireIncident(c, i.incidentId);
      if (i.supersedesId) {
        const old = await c.db.decision.findFirst({ where: { id: i.supersedesId, incidentId: i.incidentId }, include: { supersededBy: { select: { id: true } } } });
        if (!old) throw new NotFoundError("The decision to replace was not found.");
        if (old.supersededBy) throw new ConflictError("This decision was already replaced.");
      }
      const row = await c.db.decision
        .create({ data: { incidentId: i.incidentId, decision, rationale, madeById: c.actor.id, madeAt: c.now(), supersedesId: i.supersedesId } })
        .catch((e) => {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictError("This decision was already replaced.");
          throw e;
        });
      await recordEvent(c, { incidentId: i.incidentId, type: "decision.logged", payload: { decisionId: row.id, decision, rationale } });
      return row;
    }),
  );
}

export async function listTasks(ctx: Ctx, i: { incidentId: string; followUps: boolean }) {
  assertCan(ctx.actor, "view");
  return ctx.db.task.findMany({
    where: { incidentId: i.incidentId, isFollowUp: i.followUps, deletedAt: null },
    include: { owner: { select: { id: true, name: true } } },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
}

export async function listDecisions(ctx: Ctx, incidentId: string) {
  assertCan(ctx.actor, "view");
  return ctx.db.decision.findMany({
    where: { incidentId },
    include: { madeBy: { select: { name: true } }, supersededBy: { select: { id: true } } },
    orderBy: { madeAt: "desc" },
  });
}

/** Open tasks of one user across incidents, earliest due first, so overdue ones lead. */
export async function listMyTasks(ctx: Ctx, userId: string) {
  assertCan(ctx.actor, "view");
  return ctx.db.task.findMany({
    where: { ownerId: userId, status: { not: "done" }, deletedAt: null, incident: { deletedAt: null } },
    include: { owner: { select: { id: true, name: true } }, incident: { select: { number: true, title: true, severity: true } } },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
}

/** Follow-ups due in the period. "onTime" were completed by their due date. */
export async function getFollowUpStats(ctx: Ctx, period: { from: Date; to: Date }) {
  assertCan(ctx.actor, "view");
  const rows = await ctx.db.task.findMany({
    where: { isFollowUp: true, deletedAt: null, incident: { deletedAt: null }, dueAt: { gte: period.from, lt: period.to } },
    select: { status: true, dueAt: true, completedAt: true },
  });
  const done = rows.filter((r) => r.status === "done");
  return {
    total: rows.length,
    done: done.length,
    onTime: done.filter((r) => r.completedAt && r.dueAt && r.completedAt <= r.dueAt).length,
    overdue: rows.filter((r) => r.status !== "done" && r.dueAt && r.dueAt < ctx.now()).length,
  };
}
