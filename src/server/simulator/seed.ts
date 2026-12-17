import { createHash } from "node:crypto";
import type { IncidentStatus, Prisma, PrismaClient, ServiceTier } from "@prisma/client";
import { hash } from "bcryptjs";
import { triage } from "@/server/alerts/triage";
import { CADENCE_MIN } from "@/server/incidents/cadence";
import { postmortemDueAt } from "@/server/postmortem/due";
import type { Content } from "@/server/postmortem/sections";
import { EVENTS, type EventPayload, type EventType } from "@/server/timeline/events";
import { hashApiKey, simulatorKey } from "./key";
import { HISTORY, SERVICES, TEAMS, TEMPLATES, TRIAGE_RULES, USERS, type Past } from "./seed-data";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const SHIFT_WEEKS = 14;
const LEVEL_TIMEOUT_MIN = 5;

/** The same name always gives the same id, so a second run finds its own rows. */
export function seedId(name: string): string {
  const h = createHash("sha256").update(`incidenthub-seed:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** mulberry32: repeatable values from a fixed seed. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type SeedEnv = { NODE_ENV?: string; ALLOW_DEMO_SEED?: string; SEED_PASSWORD?: string; AUTH_SECRET?: string };
type Person = { id: string; name: string };
type World = {
  now: Date;
  users: Map<string, Person>;
  services: Map<string, { id: string; name: string; policyId: string; team: string; tier: ServiceTier; customerFacing: boolean }>;
};

/** Fills a demo database. Safe to run again: existing rows are left alone. */
export async function seed(db: PrismaClient, opts: { now?: Date; env?: SeedEnv } = {}) {
  const env = opts.env ?? (process.env as SeedEnv);
  if (env.NODE_ENV === "production" && env.ALLOW_DEMO_SEED !== "true")
    throw new Error("Refusing to seed demo data in production. Set ALLOW_DEMO_SEED=true only for a demo environment.");
  if (!env.SEED_PASSWORD) throw new Error("Set SEED_PASSWORD, the shared password of the demo users.");
  if (!env.AUTH_SECRET) throw new Error("Set AUTH_SECRET. The simulator key is derived from it.");
  const now = opts.now ?? new Date();

  const world = await seedCatalog(db, now, env.SEED_PASSWORD, env.AUTH_SECRET);
  let createdIncidents = 0;
  for (const [i, past] of HISTORY.entries()) if (await seedIncident(db, world, past, i)) createdIncidents++;
  await seedNoise(db, world);

  const [users, teams, services, incidents] = await Promise.all([db.user.count(), db.team.count(), db.service.count(), db.incident.count()]);
  return { users, teams, services, incidents, createdIncidents };
}

async function seedCatalog(db: PrismaClient, now: Date, password: string, authSecret: string): Promise<World> {
  const passwordHash = await hash(password, 12);
  return db.$transaction(async (tx) => {
    const users = new Map<string, Person>();
    for (const u of USERS) {
      const row = await tx.user.upsert({
        where: { email: u.email },
        update: {},
        create: { name: u.name, email: u.email, role: u.role, passwordHash, mustChangePassword: false },
      });
      users.set(u.email, row);
    }
    const admin = users.get("admin@example.com")!;

    // Handover is Monday 09:00 UTC. The rotation started before the oldest incident.
    const monday = new Date(now);
    monday.setUTCHours(9, 0, 0, 0);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - SHIFT_WEEKS * 7);

    const teams = new Map<string, { id: string; policyId: string }>();
    for (const name of TEAMS) {
      const team = await tx.team.upsert({ where: { name }, update: {}, create: { name } });
      const members = USERS.filter((u) => u.team === name).map((u) => users.get(u.email)!);
      await tx.teamMember.createMany({ data: members.map((m) => ({ teamId: team.id, userId: m.id })), skipDuplicates: true });

      const schedule =
        (await tx.schedule.findFirst({ where: { teamId: team.id }, orderBy: { createdAt: "asc" } })) ??
        (await tx.schedule.create({
          data: {
            teamId: team.id,
            name: `${name} on-call`,
            layers: { create: { startAt: monday, shiftDays: 7, users: { create: members.map((m, position) => ({ userId: m.id, position })) } } },
          },
        }));
      const policy = await tx.escalationPolicy.upsert({
        where: { name: `${name} policy` },
        update: {},
        create: {
          name: `${name} policy`,
          levels: {
            create: [
              { level: 1, targetType: "schedule", scheduleId: schedule.id, timeoutMin: LEVEL_TIMEOUT_MIN },
              { level: 2, targetType: "user", userId: members[1].id, timeoutMin: 10 },
              { level: 3, targetType: "user", userId: admin.id, timeoutMin: 15 },
            ],
          },
        },
      });
      teams.set(name, { id: team.id, policyId: policy.id });
    }

    const services: World["services"] = new Map();
    for (const s of SERVICES) {
      const team = teams.get(s.team)!;
      const row = await tx.service.upsert({
        where: { key: s.key },
        update: {},
        create: {
          key: s.key, name: s.name, description: s.description, tier: s.tier, customerFacing: s.customerFacing,
          teamId: team.id, escalationPolicyId: team.policyId, runbookUrl: `https://runbooks.example.com/${s.key}`,
        },
      });
      services.set(s.key, { id: row.id, name: row.name, policyId: row.escalationPolicyId, team: s.team, tier: row.tier, customerFacing: row.customerFacing });
    }
    await tx.serviceDependency.createMany({
      data: SERVICES.flatMap((s) => (s.dependsOn ?? []).map((d) => ({ serviceId: services.get(s.key)!.id, dependsOnId: services.get(d)!.id }))),
      skipDuplicates: true,
    });

    for (const [i, r] of TRIAGE_RULES.entries())
      await tx.triageRule.upsert({ where: { id: seedId(`triage-${i}`) }, update: {}, create: { id: seedId(`triage-${i}`), position: i + 1, ...r } });
    for (const t of TEMPLATES)
      await tx.updateTemplate.upsert({ where: { status_name: { status: t.status, name: t.name } }, update: {}, create: t });
    // Follows AUTH_SECRET when that changes. A revoked key stays revoked.
    const apiKeyHash = hashApiKey(simulatorKey(authSecret));
    await tx.integration.upsert({ where: { name: "Simulator" }, update: { apiKeyHash }, create: { name: "Simulator", type: "simulator", apiKeyHash } });

    return { now, users, services };
  });
}

/** One closed incident with everything that would have been written while it was open. Returns false if it exists. */
async function seedIncident(db: PrismaClient, w: World, p: Past, index: number): Promise<boolean> {
  const incidentId = seedId(`incident-${index}`);
  if (await db.incident.findUnique({ where: { id: incidentId }, select: { id: true } })) return false;

  const rnd = random(1000 + index);
  const at = (from: Date, minutes: number) => new Date(from.getTime() + minutes * MIN);
  const main = w.services.get(p.services[0])!;
  const affected = p.services.map((k) => w.services.get(k)!);
  const members = USERS.filter((u) => u.team === main.team).map((u) => w.users.get(u.email)!);
  const [first, second] = index % 2 === 0 ? members : [members[1], members[0]];
  const responder = p.escalated ? second : first;
  const comms = w.users.get(main.team === "Web" ? "priya@example.com" : "hana@example.com")!;
  const reporter = p.source === "customer" ? w.users.get("support@example.com")! : responder;

  const startedAt = new Date(w.now.getTime() - p.daysAgo * DAY - Math.floor(rnd() * 8 * 60) * MIN);
  const detectedAt = at(startedAt, p.ttd);
  const major = p.severity === "SEV1" || p.severity === "SEV2";
  const automatic = p.source === "auto" && p.severity === "SEV1";
  const firstPageAt = major ? at(detectedAt, 0.1) : null;
  const ackedAt = firstPageAt && at(firstPageAt, p.tta);
  const declaredAt = automatic ? detectedAt : at(ackedAt ?? detectedAt, 2);
  const mitigatedAt = at(declaredAt, p.ttm);
  const resolvedAt = at(mitigatedAt, p.settle);
  const identifiedAt = at(declaredAt, Math.round(p.ttm * 0.5));

  const events: { type: EventType; occurredAt: Date; actorId: string | null; payload: Prisma.InputJsonValue; highlighted: boolean }[] = [];
  const log = <T extends EventType>(type: T, occurredAt: Date, actor: Person | null, payload: EventPayload<T>, highlighted = false) =>
    void events.push({ type, occurredAt, actorId: actor?.id ?? null, payload: EVENTS[type].parse(payload) as Prisma.InputJsonValue, highlighted });

  await db.$transaction(async (tx) => {
    await tx.incident.create({
      data: {
        id: incidentId, title: p.title, severity: p.severity, status: "resolved", customerImpact: p.impact, detectionSource: p.source,
        description: `${p.title}. Affects ${affected.map((s) => s.name).join(" and ")}.`,
        rootCauseCategory: p.category, resolutionSummary: p.fix, startedAt, detectedAt, acknowledgedAt: ackedAt ?? declaredAt, declaredAt,
        mitigatedAt, resolvedAt, createdById: automatic ? null : responder.id, createdAt: declaredAt,
        services: { create: affected.map((s) => ({ serviceId: s.id })) },
        roles: {
          create: [
            { userId: responder.id, role: "IC", assignedAt: ackedAt ?? declaredAt },
            ...(major ? [{ userId: comms.id, role: "COMMS" as const, assignedAt: at(declaredAt, 5) }] : []),
            ...(p.escalated ? [{ userId: first.id, role: "RESPONDER" as const, assignedAt: at(declaredAt, 15) }] : []),
          ],
        },
      },
    });

    if (p.deploy) {
      const author = first.name;
      await tx.deployEvent.create({
        data: { id: seedId(`deploy-${index}`), serviceId: main.id, version: `v2.${index + 10}.0`, author, deployedAt: at(startedAt, -6), createdAt: at(startedAt, -6) },
      });
    }

    // Every incident starts from an alert: a monitor's, or an issue somebody reported.
    const alertId = seedId(`alert-${index}`);
    const manual = p.source !== "auto";
    const severity = p.severity === "SEV1" ? "critical" : major ? "high" : "warning";
    const outcome = triage({ severity, tier: main.tier, customerFacing: main.customerFacing });
    await tx.alert.create({
      data: {
        id: alertId, serviceId: main.id, source: manual ? "manual" : "prometheus", fingerprint: `seed-${index}`, title: p.title, description: p.impact,
        severity, status: "resolved", count: 1 + Math.floor(rnd() * 12), occurredAt: startedAt, receivedAt: detectedAt, lastSeenAt: identifiedAt,
        linkedAt: declaredAt, ackedAt, ackedById: ackedAt ? responder.id : null, resolvedAt: mitigatedAt, incidentId, createdAt: detectedAt,
        createdById: manual ? reporter.id : null, rawPayload: { seeded: true },
        triageOutcome: outcome.reason, suggestedSeverity: outcome.severity,
      },
    });

    if (firstPageAt && ackedAt) {
      const chainId = seedId(`chain-${index}`);
      const base = { chainId, alertId, incidentId, policyId: main.policyId };
      const page1 = seedId(`page-${index}-1`);
      const page2 = seedId(`page-${index}-2`);
      log("page.sent", firstPageAt, null, { pageId: page1, user: first.name, level: 1 });
      if (p.escalated) {
        const second1 = at(firstPageAt, LEVEL_TIMEOUT_MIN);
        await tx.page.createMany({
          data: [
            { ...base, id: page1, userId: first.id, level: 1, status: "escalated", sentAt: firstPageAt, escalateAt: second1, createdAt: firstPageAt },
            { ...base, id: page2, userId: second.id, level: 2, status: "acknowledged", sentAt: second1, escalateAt: at(second1, 10), ackedAt, ackedById: responder.id, createdAt: second1 },
          ],
        });
        log("page.escalated", second1, null, { pageId: page1, user: first.name, level: 1, reason: "timeout" });
        log("page.sent", second1, null, { pageId: page2, user: second.name, level: 2 });
      } else {
        await tx.page.create({
          data: { ...base, id: page1, userId: first.id, level: 1, status: "acknowledged", sentAt: firstPageAt, escalateAt: at(firstPageAt, LEVEL_TIMEOUT_MIN), ackedAt, ackedById: responder.id, createdAt: firstPageAt },
        });
      }
      log("page.acknowledged", ackedAt, responder, { pageId: p.escalated ? page2 : page1, user: responder.name });
    }

    log("incident.declared", declaredAt, automatic ? null : responder, { severity: p.severity, automatic }, true);
    log("alert.linked", declaredAt, null, { alertId, title: p.title, service: main.name, severity, count: 1 });
    log("role.assigned", ackedAt && ackedAt > declaredAt ? ackedAt : declaredAt, responder, { role: "IC", user: responder.name });
    if (major) log("role.assigned", at(declaredAt, 5), responder, { role: "COMMS", user: comms.name });
    if (p.escalated) log("responder.added", at(declaredAt, 15), responder, { user: first.name });
    log("note.added", at(declaredAt, Math.round(p.ttm * 0.3)), responder, {
      text: p.deploy ? "The errors began minutes after the last release. Comparing the two versions." : "Nothing was released recently. Checking logs and dependencies.",
    });
    log("incident.status_changed", identifiedAt, responder, { from: "investigating", to: "identified" });
    log("note.added", at(identifiedAt, 1), responder, { text: `Cause found: ${p.cause}` }, true);

    if (major) {
      const decisionId = seedId(`decision-${index}`);
      const decision = p.deploy ? "Roll back the release" : "Apply the fix to production now";
      const rationale = p.deploy ? "Rolling back is faster and safer than a forward fix." : "Customers are affected and the change is small.";
      const madeAt = at(identifiedAt, 2);
      await tx.decision.create({ data: { id: decisionId, incidentId, decision, rationale, madeById: responder.id, madeAt, createdAt: madeAt } });
      log("decision.logged", madeAt, responder, { decisionId, decision, rationale }, true);
    }

    const taskId = seedId(`task-${index}`);
    const taskTitle = p.deploy ? "Roll back and confirm error rates" : "Apply the fix and confirm recovery";
    await tx.task.create({ data: { id: taskId, incidentId, title: taskTitle, ownerId: first.id, status: "done", completedAt: mitigatedAt, createdAt: at(identifiedAt, 3) } });
    log("task.created", at(identifiedAt, 3), responder, { taskId, title: taskTitle, owner: first.name, followUp: false });
    log("task.status_changed", mitigatedAt, first, { taskId, title: taskTitle, from: "todo", to: "done" });

    // Updates come a few minutes before each is due, except the missed ones.
    const cadence = CADENCE_MIN[p.severity];
    const times: Date[] = [];
    if (cadence) {
      let missed = p.missedUpdates ?? 0;
      for (let last = declaredAt; ; ) {
        const gap = missed-- > 0 ? cadence + 12 : cadence - 4;
        last = at(last, gap);
        if (last >= resolvedAt) break;
        times.push(last);
      }
    }
    for (const [i, publishedAt] of [...times, ...(major ? [resolvedAt] : [])].entries()) {
      const status: IncidentStatus = publishedAt >= resolvedAt ? "resolved" : publishedAt >= mitigatedAt ? "monitoring" : publishedAt >= identifiedAt ? "identified" : "investigating";
      const next = cadence ? at(publishedAt, cadence).toISOString().slice(11, 16) + " UTC" : "";
      const body = TEMPLATES.find((t) => t.status === status)!.body
        .replace("{{service}}", main.name).replace("{{impact}}", p.impact)
        .replace("{{next_update}}", status === "resolved" ? "none planned" : next);
      const audience = status === "resolved" || i % 2 === 0 ? (affected.some((s) => s.name === "Auth Service") ? "stakeholders" : "public") : "stakeholders";
      const id = seedId(`update-${index}-${i}`);
      await tx.statusUpdate.create({ data: { id, incidentId, audience, status, body, authorId: comms.id, publishedAt } });
      log("update.published", publishedAt, comms, { updateId: id, audience, body });
    }

    log("incident.mitigated", mitigatedAt, responder, { mitigated: true }, true);
    log("incident.status_changed", mitigatedAt, responder, { from: "identified", to: "monitoring" });
    log("alert.resolved", mitigatedAt, null, { alertId, title: p.title, service: main.name });
    log("incident.resolved", resolvedAt, responder, { summary: p.fix }, true);

    const due = postmortemDueAt(resolvedAt, "UTC");
    for (const [i, f] of (p.followUps ?? []).entries()) {
      const id = seedId(`followup-${index}-${i}`);
      const dueAt = f.state === "open" ? endOfDay(new Date(w.now.getTime() + (5 + i) * DAY)) : new Date(Math.min(endOfDay(at(resolvedAt, 10 * 24 * 60)).getTime(), w.now.getTime() - DAY));
      const completedAt = f.state === "done" ? new Date(dueAt.getTime() - 2 * DAY) : f.state === "done_late" ? new Date(dueAt.getTime() + 3 * DAY) : null;
      const owner = i % 2 === 0 ? first : second;
      await tx.task.create({
        data: { id, incidentId, title: f.title, ownerId: owner.id, status: completedAt ? "done" : i === 0 ? "in_progress" : "todo", isFollowUp: true, dueAt, completedAt, createdAt: at(resolvedAt, 20 + i) },
      });
      log("task.created", at(resolvedAt, 20 + i), responder, { taskId: id, title: f.title, owner: owner.name, followUp: true });
      if (completedAt) log("task.status_changed", completedAt, owner, { taskId: id, title: f.title, from: "todo", to: "done" });
    }

    if (p.postmortem) {
      const published = p.postmortem === "on_time" ? new Date(due.getTime() - DAY - 9 * 60 * MIN) : p.postmortem === "late" ? new Date(due.getTime() + 2 * DAY) : null;
      const text = {
        summary: `${p.title}. ${p.cause} ${p.fix}`,
        impactUsers: `${p.impact}.`,
        impactRevenue: p.severity === "SEV1" ? "Finance is estimating the lost orders." : "No measurable loss.",
        rootCause: p.cause,
        contributingFactors: p.deploy ? "The release checks did not cover this case." : "The warning signs were visible, but no alert watched them.",
        wentWell: `The fix was in place ${p.ttm} minutes after the incident was declared.`,
        wentWrong: p.escalated ? "The first page was not answered, which cost five minutes." : "It took time to find the right dashboard.",
        lessonsLearned: "Small, reversible changes shorten incidents.",
      } satisfies Content;
      await tx.postmortem.create({
        data: {
          id: seedId(`postmortem-${index}`), incidentId, ownerId: responder.id, dueAt: due, createdAt: resolvedAt,
          status: published ? "published" : "draft", publishedAt: published,
          content: published ? text : { summary: text.summary },
        },
      });
    }

    // seq follows insertion, so insert in the order things happened.
    events.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    for (const e of events) await tx.timelineEvent.create({ data: { ...e, incidentId, createdAt: e.occurredAt } });
  });
  return true;
}

function endOfDay(d: Date) {
  const e = new Date(d);
  e.setUTCHours(23, 59, 59, 0);
  return e;
}

/** Alerts nobody needed to act on, and routine deploys. They give the noise ratio something to count. */
async function seedNoise(db: PrismaClient, w: World) {
  const rnd = random(7);
  const titles = ["CPU above 80%", "Memory above 75%", "Disk 70% full", "Slow response on one node", "Queue longer than usual"];
  const keys = ["internal-reports", "search-api", "search-api", "internal-reports", "checkout-web", "auth-service"];
  const time = (days: number) => new Date(w.now.getTime() - Math.round(days * DAY));
  const alerts: Prisma.AlertCreateManyInput[] = [];
  const deploys: Prisma.DeployEventCreateManyInput[] = [];
  for (let i = 0; i < 36; i++) {
    const at = time(1 + rnd() * 88);
    const resolvedAt = new Date(at.getTime() + (5 + Math.floor(rnd() * 40)) * MIN);
    const key = keys[Math.floor(rnd() * keys.length)];
    const info = rnd() < 0.2;
    const service = w.services.get(key)!;
    const severity = info ? ("info" as const) : ("warning" as const);
    const outcome = triage({ severity, tier: service.tier, customerFacing: service.customerFacing });
    alerts.push({
      id: seedId(`noise-${i}`), serviceId: service.id, source: rnd() < 0.5 ? "prometheus" : "grafana", fingerprint: `seed-noise-${i}`,
      title: titles[Math.floor(rnd() * titles.length)], severity, status: "resolved", count: 1 + Math.floor(rnd() * 5),
      triageOutcome: outcome.reason, suggestedSeverity: outcome.severity, occurredAt: at, receivedAt: at, lastSeenAt: resolvedAt, resolvedAt, createdAt: at, rawPayload: { seeded: true },
    });
  }
  const services = [...w.services.entries()];
  const authors = USERS.filter((u) => u.team).map((u) => u.name);
  for (let i = 0; i < 30; i++) {
    const deployedAt = time(1 + i * 3 + rnd());
    const [, s] = services[i % services.length];
    deploys.push({ id: seedId(`routine-deploy-${i}`), serviceId: s.id, version: `v1.${60 - i}.0`, author: authors[i % authors.length], deployedAt, createdAt: deployedAt });
  }
  await db.alert.createMany({ data: alerts, skipDuplicates: true });
  await db.deployEvent.createMany({ data: deploys, skipDuplicates: true });
}
