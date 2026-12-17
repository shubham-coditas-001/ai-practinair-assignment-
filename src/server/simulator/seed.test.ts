import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { verifyCredentials } from "@/server/auth/credentials";
import { incidentMetrics } from "@/server/metrics/formulas";
import { resetDb } from "@/test/helpers";
import { seed } from "./seed";
import { HISTORY, USERS } from "./seed-data";

const env = { SEED_PASSWORD: "demo-password-for-tests", AUTH_SECRET: process.env.AUTH_SECRET, NODE_ENV: "test" };
const counts = async () => ({
  users: await prisma.user.count(), teams: await prisma.team.count(), members: await prisma.teamMember.count(), services: await prisma.service.count(),
  deps: await prisma.serviceDependency.count(), schedules: await prisma.schedule.count(), layerUsers: await prisma.scheduleLayerUser.count(),
  levels: await prisma.escalationLevel.count(), rules: await prisma.triageRule.count(), templates: await prisma.updateTemplate.count(),
  integrations: await prisma.integration.count(), incidents: await prisma.incident.count(), alerts: await prisma.alert.count(), pages: await prisma.page.count(),
  tasks: await prisma.task.count(), updates: await prisma.statusUpdate.count(), events: await prisma.timelineEvent.count(),
  postmortems: await prisma.postmortem.count(), deploys: await prisma.deployEvent.count(),
});

describe("seed", () => {
  beforeAll(async () => {
    await resetDb();
    await seed(prisma, { env });
  });

  it("TC-14.2-1 creates the listed data and every seeded role can sign in", async () => {
    expect(await counts()).toMatchObject({ users: 9, teams: 3, members: 6, services: 5, deps: 1, schedules: 3, levels: 9, rules: 5, templates: 4, integrations: 1, incidents: HISTORY.length });
    for (const email of ["admin@example.com", "priya@example.com", "viewer@example.com"])
      expect((await verifyCredentials(email, env.SEED_PASSWORD, "127.0.0.1"))?.email).toBe(email);
    expect(await prisma.user.count({ where: { mustChangePassword: true } })).toBe(0);
  });

  it("TC-14.2-1 history lies in the past and matches the metric formulas", async () => {
    const now = new Date();
    const rows = await prisma.incident.findMany({ include: { pages: { orderBy: { sentAt: "asc" } }, timelineEvents: { orderBy: { seq: "asc" } }, postmortem: true }, orderBy: { number: "asc" } });
    for (const [i, r] of rows.entries()) {
      const p = HISTORY[i];
      const acks = r.pages.flatMap((x) => (x.ackedAt ? [x.ackedAt] : []));
      const m = incidentMetrics({ ...r, firstPage: r.pages[0], firstAckAt: acks[0] });
      expect(m.ttd).toBe(p.ttd * 60_000);
      expect(m.ttm).toBe(p.ttm * 60_000);
      expect(m.ttr).toBe((p.ttm + p.settle) * 60_000);
      expect(m.tta).toBe(r.pages.length ? p.tta * 60_000 : null);
      expect(r.resolvedAt! < now).toBe(true);
      expect(r.timelineEvents.every((e) => e.occurredAt < now)).toBe(true);
      expect(r.postmortem !== null).toBe(r.severity === "SEV1" || r.severity === "SEV2");
      if (r.postmortem?.publishedAt) expect(r.postmortem.publishedAt < now && r.postmortem.publishedAt > r.resolvedAt!).toBe(true);
    }
    expect(await prisma.task.count({ where: { isFollowUp: true, status: { not: "done" }, dueAt: { lt: now } } })).toBeGreaterThan(0);
    expect(await prisma.postmortem.count({ where: { status: "draft", dueAt: { lt: now } } })).toBeGreaterThan(0);
  });

  it("TC-14.2-2 running it twice creates no duplicates", async () => {
    const before = await counts();
    await seed(prisma, { env });
    expect(await counts()).toEqual(before);
  });

  it("TC-14.2-3 refuses production without the override", async () => {
    await expect(seed(prisma, { env: { ...env, NODE_ENV: "production" } })).rejects.toThrow(/ALLOW_DEMO_SEED/);
    await expect(seed(prisma, { env: { ...env, SEED_PASSWORD: undefined } })).rejects.toThrow(/SEED_PASSWORD/);
  });

  it("TC-14.2-4 every seeded team has a rotation that covers now", async () => {
    const teams = await prisma.team.findMany({ include: { schedules: { include: { layers: { include: { users: { include: { user: true } } } } } } } });
    for (const t of teams) {
      const layer = t.schedules[0].layers[0];
      expect(layer.startAt < new Date()).toBe(true);
      expect(layer.users.filter((u) => u.user.active)).toHaveLength(USERS.filter((u) => u.team === t.name).length);
    }
  });
});
