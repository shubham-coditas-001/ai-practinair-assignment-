import { Prisma, type SystemRole } from "@prisma/client";
import { compare } from "bcryptjs";
import type { z } from "zod";
import { inTx, type Ctx, type UserCtx } from "@/lib/ctx";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { withSpan } from "@/lib/telemetry";
import { recordAudit } from "@/server/audit/service";
import { hashPassword } from "./credentials";
import { clearAttempts, reserveAttempt } from "./lockout";
import { assertCan } from "./permissions";
import type { changePasswordInput, createUserInput, profileInput, updateUserInput } from "./schemas";

/** Everything except the password hash, which never leaves this module. */
const SAFE = {
  id: true, name: true, email: true, role: true, phone: true, timezone: true, active: true,
  mustChangePassword: true, lastSignInAt: true,
  memberships: { select: { team: { select: { id: true, name: true } } }, orderBy: { team: { name: "asc" } } },
} satisfies Prisma.UserSelect;
type SafeRow = Prisma.UserGetPayload<{ select: typeof SAFE }>;
const toUser = ({ memberships, ...u }: SafeRow) => ({ ...u, teams: memberships.map((m) => m.team) });
export type AdminUser = ReturnType<typeof toUser>;

const audited = (u: AdminUser) => ({
  name: u.name, email: u.email, role: u.role, phone: u.phone, timezone: u.timezone, active: u.active,
  teams: u.teams.map((t) => t.name),
});

export type UserFilters = { q?: string; role?: SystemRole; teamId?: string; active?: boolean };

export async function listUsers(ctx: Ctx, f: UserFilters = {}): Promise<AdminUser[]> {
  assertCan(ctx.actor, "admin");
  const text = f.q?.trim();
  const rows = await ctx.db.user.findMany({
    where: {
      role: f.role,
      active: f.active,
      memberships: f.teamId ? { some: { teamId: f.teamId } } : undefined,
      OR: text
        ? [{ name: { contains: text, mode: "insensitive" } }, { email: { contains: text, mode: "insensitive" } }]
        : undefined,
    },
    select: SAFE,
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  return rows.map(toUser);
}

async function load(ctx: Ctx, id: string): Promise<AdminUser> {
  const row = await ctx.db.user.findUnique({ where: { id }, select: SAFE });
  if (!row) throw new NotFoundError("This user no longer exists.");
  return toUser(row);
}

/** Serialises changes that could remove an Admin, so two at once cannot remove the last two. */
const lockAdmins = (ctx: Ctx) => ctx.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('users.admins', 0))`;

async function assertAnotherAdmin(ctx: Ctx, exceptId: string, message: string) {
  const others = await ctx.db.user.count({ where: { role: "ADMIN", active: true, id: { not: exceptId } } });
  if (others === 0) throw new ConflictError(message, "last_admin");
}

async function assertTeams(ctx: Ctx, teamIds: string[]) {
  if ((await ctx.db.team.count({ where: { id: { in: teamIds } } })) !== teamIds.length)
    throw new ValidationError("Check the highlighted fields.", { teamIds: "One of these teams no longer exists." });
}

function emailTaken(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
    throw new ValidationError("Check the highlighted fields.", { email: "Another user already has this email." });
  throw e;
}

export async function createUser(ctx: Ctx, i: z.output<typeof createUserInput>): Promise<AdminUser> {
  assertCan(ctx.actor, "admin");
  return withSpan("auth.createUser", {}, async () => {
    const passwordHash = await hashPassword(i.password);
    return inTx(ctx, async (c) => {
      await assertTeams(c, i.teamIds);
      const { id } = await c.db.user.create({
        data: {
          name: i.name, email: i.email.trim().toLowerCase(), role: i.role, phone: i.phone, timezone: i.timezone,
          passwordHash, mustChangePassword: true,
          memberships: { create: i.teamIds.map((teamId) => ({ teamId })) },
        },
        select: { id: true },
      });
      const user = await load(c, id);
      await recordAudit(c, { action: "user.create", entityType: "user", entityId: id, entityName: user.name, after: audited(user) });
      return user;
    }).catch(emailTaken);
  });
}

export async function updateUser(ctx: Ctx, i: z.output<typeof updateUserInput>): Promise<AdminUser> {
  assertCan(ctx.actor, "admin");
  return withSpan("auth.updateUser", { "user.id": i.id }, () =>
    inTx(ctx, async (c) => {
      await lockAdmins(c);
      const before = await load(c, i.id);
      await assertTeams(c, i.teamIds);
      if (before.role === "ADMIN" && before.active && i.role !== "ADMIN")
        await assertAnotherAdmin(c, i.id, "This is the last active Admin. Make someone else an Admin first.");
      if (before.role !== "VIEWER" && i.role === "VIEWER") await assertNoOpenRoles(c, i.id);
      const current = before.teams.map((t) => t.id);
      await c.db.user.update({
        where: { id: i.id },
        data: {
          name: i.name, email: i.email.trim().toLowerCase(), role: i.role, phone: i.phone, timezone: i.timezone,
          memberships: {
            deleteMany: { teamId: { notIn: i.teamIds } },
            create: i.teamIds.filter((t) => !current.includes(t)).map((teamId) => ({ teamId })),
          },
        },
      });
      const after = await load(c, i.id);
      await recordAudit(c, {
        action: before.role === after.role ? "user.update" : "user.role_change",
        entityType: "user", entityId: i.id, entityName: after.name, before: audited(before), after: audited(after),
      });
      return after;
    }).catch(emailTaken),
  );
}

/** A Viewer cannot hold an incident role. */
async function assertNoOpenRoles(ctx: Ctx, userId: string) {
  const open = await openIncidents(ctx, userId);
  if (open.length)
    throw new ValidationError("Check the highlighted fields.", {
      role: `A Viewer cannot hold an incident role. Reassign their role on ${open.map((n) => `INC-${n}`).join(", ")} first.`,
    });
}

async function openIncidents(ctx: Ctx, userId: string): Promise<number[]> {
  const rows = await ctx.db.incident.findMany({
    where: { status: { not: "resolved" }, deletedAt: null, roles: { some: { userId } } },
    select: { number: true },
    orderBy: { number: "asc" },
  });
  return rows.map((r) => r.number);
}

export type DeactivationImpact = { schedules: string[]; policies: string[]; incidents: number[] };

/** What is left with a gap when this person is deactivated. */
export async function getDeactivationImpact(ctx: Ctx, userId: string): Promise<DeactivationImpact> {
  assertCan(ctx.actor, "admin");
  const [schedules, policies, incidents] = await Promise.all([
    ctx.db.schedule.findMany({
      where: {
        OR: [
          { layers: { some: { users: { some: { userId } } } } },
          { overrides: { some: { userId, endsAt: { gt: ctx.now() } } } },
        ],
      },
      select: { name: true },
      orderBy: { name: "asc" },
    }),
    ctx.db.escalationPolicy.findMany({ where: { levels: { some: { userId } } }, select: { name: true }, orderBy: { name: "asc" } }),
    openIncidents(ctx, userId),
  ]);
  return { schedules: schedules.map((s) => s.name), policies: policies.map((p) => p.name), incidents };
}

export async function setUserActive(ctx: Ctx, i: { id: string; active: boolean }): Promise<DeactivationImpact | null> {
  assertCan(ctx.actor, "admin");
  return withSpan("auth.setUserActive", { "user.id": i.id }, () =>
    inTx(ctx, async (c) => {
      await lockAdmins(c);
      const before = await load(c, i.id);
      if (before.active === i.active) return null;
      if (!i.active && before.role === "ADMIN")
        await assertAnotherAdmin(c, i.id, "This is the last active Admin, so it cannot be deactivated.");
      await c.db.user.update({ where: { id: i.id }, data: { active: i.active } });
      await recordAudit(c, {
        action: i.active ? "user.activate" : "user.deactivate",
        entityType: "user", entityId: i.id, entityName: before.name, before: { active: before.active }, after: { active: i.active },
      });
      return i.active ? null : getDeactivationImpact(c, i.id);
    }),
  );
}

async function storePassword(ctx: Ctx, user: { id: string; name: string }, plain: string, mustChangePassword: boolean) {
  const passwordHash = await hashPassword(plain);
  await inTx(ctx, async (c) => {
    await c.db.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword } });
    // No values: the entry only says that it happened.
    await recordAudit(c, { action: "user.password_set", entityType: "user", entityId: user.id, entityName: user.name });
  });
}

/** An Admin sets a new initial password, which the user must change at the next request. */
export async function resetPassword(ctx: Ctx, i: { id: string; password: string }) {
  assertCan(ctx.actor, "admin");
  await storePassword(ctx, await load(ctx, i.id), i.password, true);
}

export async function getProfile(ctx: UserCtx) {
  return load(ctx, ctx.actor.id);
}

/** Always the signed-in user: there is no id to pass. */
export async function updateProfile(ctx: UserCtx, i: z.output<typeof profileInput>) {
  return inTx(ctx, async (c) => {
    const before = await load(c, ctx.actor.id);
    await c.db.user.update({
      where: { id: ctx.actor.id },
      data: { name: i.name, phone: i.phone, timezone: i.timezone },
    });
    const after = await load(c, ctx.actor.id);
    await recordAudit(c, {
      action: "user.update", entityType: "user", entityId: after.id, entityName: after.name, before: audited(before), after: audited(after),
    });
  });
}

/** Also used for the forced change at first sign-in, so it does not need a full session. */
export async function changePassword(ctx: UserCtx, i: z.output<typeof changePasswordInput>) {
  const user = await ctx.db.user.findUniqueOrThrow({
    where: { id: ctx.actor.id },
    select: { id: true, name: true, passwordHash: true },
  });
  const scope = `change:${user.id}`;
  if (!(await reserveAttempt(ctx, scope))) throw new ValidationError("Too many wrong attempts. Try again in 15 minutes.");
  if (!(await compare(i.current, user.passwordHash)))
    throw new ValidationError("Check the highlighted fields.", { current: "This is not your current password." });
  await clearAttempts(ctx, scope);
  await storePassword(ctx, user, i.password, false);
}

/** Teams to choose from in the user form and filters. */
export async function listTeamOptions(ctx: Ctx) {
  assertCan(ctx.actor, "admin");
  return ctx.db.team.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
}
