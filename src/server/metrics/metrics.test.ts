import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { cadence, incidentMetrics, percent, stat, trend } from "./formulas";
import { getDashboard, getIncidentMetrics } from "./service";

const MIN = 60_000;
const at = (hm: string) => new Date(`2026-12-10T${hm}:00Z`);
const period = { from: new Date("2026-11-18T00:00:00Z"), to: new Date("2026-12-18T00:00:00Z") };
const clock = fakeClock();
const viewer = async () => ctxFor(await makeUser({ role: "VIEWER" }), clock.now);

const resolved = (minutes: number | null, o: NonNullable<Parameters<typeof makeIncident>[0]> = {}) => {
  const declaredAt = o.declaredAt ?? at("10:00");
  const done = minutes === null ? {} : { status: "resolved" as const, resolvedAt: new Date(declaredAt.getTime() + minutes * MIN) };
  return makeIncident({ declaredAt, ...done, ...o });
};
const makeAlert = (serviceId: string, o: { acked?: boolean; incidentId?: string; severity?: "critical" | "info" } = {}) =>
  prisma.alert.create({
    data: {
      serviceId, source: "test", fingerprint: randomUUID(), title: "a", severity: o.severity ?? "critical", rawPayload: {},
      occurredAt: at("10:00"), receivedAt: at("10:00"), lastSeenAt: at("10:00"), ackedAt: o.acked ? at("10:05") : null, incidentId: o.incidentId,
    },
  });

describe("formulas", () => {
  const f1 = { startedAt: at("10:00"), detectedAt: at("10:02"), declaredAt: at("10:09"), mitigatedAt: at("10:39"), resolvedAt: at("11:09") };
  it("TC-12.1-1 F1 gives TTD 2, TTA 4, TTM 30 and TTR 60 minutes", () => {
    expect(incidentMetrics({ ...f1, firstPage: { sentAt: at("10:02") }, firstAckAt: at("10:06") })).toEqual({ ttd: 2 * MIN, tta: 4 * MIN, ttm: 30 * MIN, ttr: 60 * MIN });
  });
  it("TC-12.1-2 an incident that was never paged has no TTA", () => {
    expect(incidentMetrics(f1).tta).toBeNull();
  });
  it("TC-12.4-2 a 2 h SEV1 with updates in 3 of 4 intervals gives 75% cadence", () => {
    const r = cadence("SEV1", at("10:00"), at("12:00"), [at("10:10"), at("10:20"), at("10:40"), at("11:45")]);
    expect([r, percent(r)]).toEqual([{ part: 3, total: 4 }, 75]);
    expect(cadence("SEV3", at("10:00"), at("12:00"), []).total).toBe(0);
  });
  it("shows no trend with fewer than 3 values", () => {
    expect(trend(stat([10, 10]), stat([20, 20, 20]))).toBeNull();
    expect(trend(stat([10, 10, 10]), stat([20, 20, 20]))).toBe(-50);
  });
});

describe("queries", () => {
  beforeEach(resetDb);

  it("TC-12.1-3 reads the chain that started on the alert, and an earlier start updates TTD", async () => {
    const s = await makeService();
    const i = await makeIncident({ startedAt: at("10:02"), detectedAt: at("10:02"), declaredAt: at("10:09"), serviceIds: [s.id] });
    const alert = await makeAlert(s.id, { incidentId: i.id });
    const userId = (await makeUser()).id;
    const page = { chainId: randomUUID(), policyId: s.escalationPolicyId, userId, escalateAt: at("10:07") };
    await prisma.page.create({ data: { ...page, alertId: alert.id, level: 1, status: "escalated", sentAt: at("10:02") } });
    await prisma.page.create({ data: { ...page, alertId: alert.id, level: 2, status: "acknowledged", sentAt: at("10:07"), ackedAt: at("10:08") } });
    // An extra page to another team is outside the first chain.
    await prisma.page.create({ data: { ...page, incidentId: i.id, chainId: randomUUID(), level: 1, sentAt: at("10:03"), ackedAt: at("10:04") } });
    const ctx = await viewer();
    expect(await getIncidentMetrics(ctx, i.id)).toEqual({ ttd: 0, tta: 6 * MIN, ttm: null, ttr: null });
    await prisma.incident.update({ where: { id: i.id }, data: { startedAt: at("09:50") } });
    expect((await getIncidentMetrics(ctx, i.id)).ttd).toBe(12 * MIN);
  });

  it("TC-12.2-2 TTR of 30, 60 and missing gives MTTR 45 with sample 2 of 3", async () => {
    for (const m of [30, 60, null]) await resolved(m);
    expect((await getDashboard(await viewer(), period)).mttr).toEqual({ mean: 45 * MIN, median: 45 * MIN, sample: 2, total: 3, trend: null });
  });

  it("TC-12.2-3 severity, service, team and period combine", async () => {
    const a = await makeService();
    const b = await makeService();
    await resolved(30, { serviceIds: [a.id], severity: "SEV1" });
    await resolved(50, { serviceIds: [a.id], severity: "SEV2" });
    await resolved(70, { serviceIds: [b.id], severity: "SEV1" });
    await resolved(90, { serviceIds: [a.id], severity: "SEV1", declaredAt: new Date("2026-11-01T10:00:00Z") });
    const ctx = await viewer();
    const d = await getDashboard(ctx, { ...period, severity: "SEV1", serviceId: a.id, teamId: a.teamId });
    expect([d.incidents.total, d.incidents.previous, d.mttr.mean]).toEqual([1, 1, 30 * MIN]);
    expect((await getDashboard(ctx, { ...period, serviceId: a.id, teamId: b.teamId })).incidents.total).toBe(0);
    expect((await getDashboard(ctx, { ...period, severity: "SEV1" })).incidents.total).toBe(2);
  });

  it("TC-12.2-4 an incident on two services counts once in the total and once per service", async () => {
    const a = await makeService();
    const b = await makeService({ teamId: a.teamId });
    await resolved(30, { serviceIds: [a.id, b.id] });
    const d = await getDashboard(await viewer(), period);
    expect([d.incidents.total, d.byService.map((r) => r.incidents), d.byTeam.map((r) => r.incidents)]).toEqual([1, [1, 1], [1]]);
    expect(d.weeks.reduce((n, w) => n + w.SEV1, 0)).toBe(1);
  });

  it("TC-12.2-5 deleted, merged and unresolved incidents are left out of MTTR", async () => {
    const kept = await resolved(30);
    await resolved(500, { deletedAt: at("12:00") });
    await resolved(500, { mergedIntoId: kept.id });
    await resolved(500, { status: "investigating" });
    const d = await getDashboard(await viewer(), period);
    expect([d.mttr.mean, d.mttr.sample, d.incidents.total, d.incidents.unresolved]).toEqual([30 * MIN, 1, 2, 1]);
  });

  it("TC-12.3-1 10 alerts with 2 acked and 3 linked give 50% noise", async () => {
    const s = await makeService();
    const i = await makeIncident({ declaredAt: at("10:00") });
    for (let n = 0; n < 10; n++) await makeAlert(s.id, { acked: n < 2, incidentId: n >= 2 && n < 5 ? i.id : undefined });
    await makeAlert(s.id, { severity: "info" });
    const d = await getDashboard(await viewer(), period);
    expect([d.noise, d.noisiest[0]?.alerts]).toEqual([{ part: 5, total: 10 }, 10]);
  });

  it("TC-12.4-1 late and missing postmortems lower completion; not yet due and optional ones are left out", async () => {
    const ownerId = (await makeUser()).id;
    const add = async (dueAt: string, published: string | null, required = true) => {
      const { id: incidentId } = await resolved(30);
      const publishedAt = published ? new Date(published) : null;
      await prisma.postmortem.create({ data: { incidentId, ownerId, required, dueAt: new Date(dueAt), publishedAt, status: published ? "published" : "draft" } });
    };
    await add("2026-12-10", "2026-12-09");
    await add("2026-12-10", "2026-12-12");
    await add("2026-12-11", null);
    await add("2026-12-11", null, false);
    await add("2026-12-17T20:00:00Z", null);
    expect((await getDashboard(await viewer(), period)).postmortems).toEqual({ part: 1, total: 3 });
  });

  it("counts a repeat when service and category match within 90 days", async () => {
    const s = await makeService();
    await resolved(30, { serviceIds: [s.id], rootCauseCategory: "Capacity", declaredAt: new Date("2026-10-01T00:00:00Z") });
    await resolved(30, { serviceIds: [s.id], rootCauseCategory: "Capacity" });
    await resolved(30, { serviceIds: [s.id], rootCauseCategory: "Process" });
    expect((await getDashboard(await viewer(), period)).repeats).toEqual({ part: 1, total: 2 });
  });

  it("TC-12.N-1 10k incidents aggregate in under 3 s", async () => {
    const s = await makeService();
    const userId = (await makeUser()).id;
    await prisma.$executeRaw`
      INSERT INTO incidents (id, title, severity, status, started_at, detected_at, declared_at, resolved_at, updated_at)
      SELECT gen_random_uuid(), 'x', 'SEV1', 'resolved', t, t, t, t + interval '40 minutes', t
      FROM (SELECT timestamptz '2026-11-18T00:00:00Z' + n * interval '4 minutes' AS t FROM generate_series(1, 10000) n) g`;
    await prisma.$executeRaw`INSERT INTO incident_services (incident_id, service_id) SELECT id, ${s.id}::uuid FROM incidents`;
    await prisma.$executeRaw`
      INSERT INTO pages (id, chain_id, incident_id, policy_id, user_id, level, status, sent_at, escalate_at, acked_at, updated_at)
      SELECT gen_random_uuid(), gen_random_uuid(), id, ${s.escalationPolicyId}::uuid, ${userId}::uuid, 1, 'acknowledged',
             declared_at, declared_at, declared_at + interval '3 minutes', declared_at FROM incidents`;
    const ctx = await viewer();
    const t = performance.now();
    const d = await getDashboard(ctx, period);
    const ms = performance.now() - t;
    console.log(`dashboard with 10k incidents: ${Math.round(ms)} ms`);
    expect([d.incidents.total, d.mtta.mean]).toEqual([10_000, 3 * MIN]);
    expect(ms).toBeLessThan(3000);
  });
});
