import { randomUUID } from "node:crypto";
import type { Incident, IncidentSeverity, Service, ServiceTier, SystemRole, User } from "@prisma/client";
import type { UserCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";

/** Empties every table, including queued jobs. Call in beforeEach. TRUNCATE skips the append-only triggers. */
export async function resetDb() {
  const rows = await prisma.$queryRaw<{ t: string }[]>`
    SELECT quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => r.t).join(", ")} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe("DELETE FROM pgboss.job");
}

let n = 0;
export const makeUser = (o: Partial<User> & { role?: SystemRole } = {}) =>
  prisma.user.create({
    data: { name: `User ${++n}`, email: `user-${randomUUID()}@example.com`, passwordHash: "x", mustChangePassword: false, ...o },
  });

/** A team, an escalation policy that targets one user at level 1 (and optionally more), and a service. */
export async function makeService(o: Partial<Service> & { tier?: ServiceTier; levelUserIds?: string[]; timeoutMin?: number } = {}) {
  const { levelUserIds, timeoutMin = 5, ...rest } = o;
  const users = levelUserIds ?? [(await makeUser()).id];
  const key = rest.key ?? `svc-${++n}`;
  const team = rest.teamId ? { id: rest.teamId } : await prisma.team.create({ data: { name: `Team ${randomUUID()}` } });
  const policy = await prisma.escalationPolicy.create({
    data: {
      name: `Policy ${randomUUID()}`,
      levels: { create: users.map((userId, i) => ({ level: i + 1, targetType: "user" as const, userId, timeoutMin })) },
    },
  });
  return prisma.service.create({
    data: { name: key, tier: "critical", customerFacing: true, ...rest, key, teamId: team.id, escalationPolicyId: rest.escalationPolicyId ?? policy.id },
  });
}

/** Inserts an incident directly, for modules that only need one to exist. */
export async function makeIncident(
  o: Partial<Incident> & { severity?: IncidentSeverity; serviceIds?: string[]; icId?: string; commsId?: string } = {},
) {
  const { serviceIds = [], icId, commsId, ...rest } = o;
  const at = rest.declaredAt ?? new Date();
  return prisma.incident.create({
    data: {
      title: "Payments failing", severity: "SEV1", startedAt: at, detectedAt: at, declaredAt: at, ...rest,
      services: { create: serviceIds.map((serviceId) => ({ serviceId })) },
      roles: { create: [...(icId ? [{ userId: icId, role: "IC" as const }] : []), ...(commsId ? [{ userId: commsId, role: "COMMS" as const }] : [])] },
    },
  });
}

/** A context with a fixed clock. Advance it with clock.set or clock.add. */
export function fakeClock(start = new Date("2026-12-17T10:00:00Z")) {
  let t = start.getTime();
  return { now: () => new Date(t), set: (d: Date) => void (t = d.getTime()), addMinutes: (m: number) => void (t += m * 60_000) };
}
export const ctxFor = (actor: User, now: () => Date = () => new Date()): UserCtx => ({ actor, db: prisma, now });
export const jobsIn = (queue: string) =>
  prisma.$queryRaw<{ data: Record<string, string>; start_after: Date }[]>`SELECT data, start_after FROM pgboss.job WHERE name = ${queue}`;
