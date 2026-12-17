import { TZDate } from "@date-fns/tz";
import { z } from "zod";
import { type Ctx, inTx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { id } from "@/lib/schemas";
import { isTimeZone } from "@/lib/time";
import { recordAudit } from "@/server/audit/service";
import { assertCan } from "@/server/auth/permissions";
import { scheduleInclude } from "./service";

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter a date and time.");
/** "2026-12-21T09:00" as wall-clock time in a timezone. */
export function fromLocal(value: string, timezone: string): Date {
  const [y, mo, d, h, mi] = value.split(/[-T:]/).map(Number);
  return new Date(new TZDate(y, mo - 1, d, h, mi, timezone).getTime());
}

export const rotationSchema = z.object({
  teamId: id,
  scheduleId: id.optional(),
  name: z.string().trim().min(1, "Enter a name.").max(100),
  timezone: z.string().refine(isTimeZone, "Enter a timezone such as Europe/London."),
  startAt: localTime,
  userIds: z.array(id).min(1, "Add at least one person.").max(50),
});
export const overrideSchema = z.object({ scheduleId: id, userId: id, startsAt: localTime, endsAt: localTime });
export const policySchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, "Enter a name.").max(100),
  levels: z
    .array(
      z.object({
        targetType: z.enum(["schedule", "user"]),
        targetId: z.uuid("Choose who to page."),
        timeoutMin: z.coerce.number().int("Use whole minutes.").min(1, "At least 1 minute.").max(1440, "At most 1440 minutes."),
      }),
    )
    .min(1, "Add at least one level.")
    .max(10),
});

/** Everyone paged must be able to acknowledge, so Viewers and inactive users are refused. */
async function requireResponders(c: Ctx, ids: string[], field: string) {
  const unique = new Set(ids);
  if ((await c.db.user.count({ where: { id: { in: [...unique] }, active: true, role: { not: "VIEWER" } } })) !== unique.size)
    throw new ValidationError("Choose active Responders or Admins.", { [field]: "Choose active Responders or Admins." });
}

/** Creates a team's weekly rotation, or replaces the people and start time of an existing one. */
export async function saveRotation(ctx: Ctx, i: z.output<typeof rotationSchema>) {
  assertCan(ctx.actor, "admin");
  return inTx(ctx, async (c) => {
    await requireResponders(c, i.userIds, "userIds");
    const before = i.scheduleId ? await c.db.schedule.findFirst({ where: { id: i.scheduleId, teamId: i.teamId }, include: scheduleInclude }) : null;
    if (i.scheduleId && !before) throw new NotFoundError("This schedule does not exist.");
    const base = { name: i.name, timezone: i.timezone };
    const schedule = before
      ? await c.db.schedule.update({ where: { id: before.id }, data: base })
      : await c.db.schedule.create({ data: { ...base, teamId: i.teamId } });
    await c.db.scheduleLayer.deleteMany({ where: { scheduleId: schedule.id } });
    const startAt = fromLocal(i.startAt, i.timezone);
    await c.db.scheduleLayer.create({ data: { scheduleId: schedule.id, startAt, users: { create: i.userIds.map((userId, position) => ({ userId, position })) } } });
    await recordAudit(c, {
      action: before ? "schedule.update" : "schedule.create", entityType: "schedule", entityId: schedule.id, entityName: i.name,
      before: before && { name: before.name, timezone: before.timezone, startAt: before.layers[0]?.startAt, userIds: before.layers[0]?.users.map((u) => u.userId) },
      after: { ...base, startAt, userIds: i.userIds },
    });
    return schedule.id;
  });
}

export async function addOverride(ctx: Ctx, i: z.output<typeof overrideSchema>) {
  assertCan(ctx.actor, "admin");
  return inTx(ctx, async (c) => {
    const s = await c.db.schedule.findUnique({ where: { id: i.scheduleId } });
    if (!s) throw new NotFoundError("This schedule does not exist.");
    await requireResponders(c, [i.userId], "userId");
    const [startsAt, endsAt] = [fromLocal(i.startsAt, s.timezone), fromLocal(i.endsAt, s.timezone)];
    if (endsAt <= startsAt) throw new ValidationError("The end must be after the start.", { endsAt: "The end must be after the start." });
    if (endsAt <= c.now()) throw new ValidationError("The override is already over.", { endsAt: "Choose a time in the future." });
    const o = await c.db.scheduleOverride.create({ data: { scheduleId: s.id, userId: i.userId, startsAt, endsAt, createdAt: c.now() } });
    await recordAudit(c, { action: "schedule.override_add", entityType: "schedule", entityId: s.id, entityName: s.name, after: { userId: i.userId, startsAt, endsAt } });
    return o.id;
  });
}

export async function removeOverride(ctx: Ctx, overrideId: string) {
  assertCan(ctx.actor, "admin");
  await inTx(ctx, async (c) => {
    const o = await c.db.scheduleOverride.findUnique({ where: { id: overrideId }, include: { schedule: true } });
    if (!o) return;
    await c.db.scheduleOverride.delete({ where: { id: o.id } });
    await recordAudit(c, {
      action: "schedule.override_remove", entityType: "schedule", entityId: o.scheduleId, entityName: o.schedule.name,
      before: { userId: o.userId, startsAt: o.startsAt, endsAt: o.endsAt },
    });
  });
}

/** Creates or replaces a policy. Chains already running use the new levels from their next step. */
export async function savePolicy(ctx: Ctx, i: z.input<typeof policySchema>) {
  assertCan(ctx.actor, "admin");
  const p = policySchema.parse(i);
  return inTx(ctx, async (c) => {
    for (const [n, l] of p.levels.entries()) {
      if (l.targetType === "user") await requireResponders(c, [l.targetId], `levels.${n}.targetId`);
      else if (!(await c.db.schedule.count({ where: { id: l.targetId } })))
        throw new ValidationError("This schedule does not exist.", { [`levels.${n}.targetId`]: "Choose a schedule." });
    }
    if (await c.db.escalationPolicy.count({ where: { name: p.name, ...(p.id && { NOT: { id: p.id } }) } }))
      throw new ValidationError("This name is already used.", { name: "This name is already used." });
    const before = p.id ? await c.db.escalationPolicy.findUnique({ where: { id: p.id }, include: { levels: { orderBy: { level: "asc" } } } }) : null;
    if (p.id && !before) throw new NotFoundError("This policy does not exist.");
    const policy = before
      ? await c.db.escalationPolicy.update({ where: { id: before.id }, data: { name: p.name } })
      : await c.db.escalationPolicy.create({ data: { name: p.name } });
    await c.db.escalationLevel.deleteMany({ where: { policyId: policy.id } });
    await c.db.escalationLevel.createMany({
      data: p.levels.map((l, n) => ({
        policyId: policy.id, level: n + 1, targetType: l.targetType, timeoutMin: l.timeoutMin, ...(l.targetType === "user" ? { userId: l.targetId } : { scheduleId: l.targetId }),
      })),
    });
    await recordAudit(c, {
      action: before ? "escalation_policy.update" : "escalation_policy.create", entityType: "escalation_policy", entityId: policy.id, entityName: p.name,
      before: before && { name: before.name, levels: before.levels.map((l) => ({ targetType: l.targetType, targetId: l.userId ?? l.scheduleId, timeoutMin: l.timeoutMin })) },
      after: { name: p.name, levels: p.levels },
    });
    return policy.id;
  });
}

export async function deletePolicy(ctx: Ctx, policyId: string) {
  assertCan(ctx.actor, "admin");
  await inTx(ctx, async (c) => {
    const p = await c.db.escalationPolicy.findUnique({ where: { id: policyId }, include: { _count: { select: { services: true, pages: true } } } });
    if (!p) return;
    if (p._count.services) throw new ConflictError(`${p._count.services} service(s) use this policy. Give them another policy first.`);
    if (p._count.pages) throw new ConflictError("This policy has page history and cannot be deleted.");
    await c.db.escalationPolicy.delete({ where: { id: p.id } });
    await recordAudit(c, { action: "escalation_policy.delete", entityType: "escalation_policy", entityId: p.id, entityName: p.name, before: { name: p.name } });
  });
}
