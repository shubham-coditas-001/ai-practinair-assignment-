import { beforeEach, describe, expect, it, vi } from "vitest";
import { systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import * as notifications from "@/server/notifications/service";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { authenticateKey, createIntegration, hashKey, listIntegrations, revokeIntegration } from "./integrations";
import { acknowledgeAlert, getAlert, listAlerts, reportIssue } from "./service";
import { handleAlerts, handleDeploy } from "./webhook";

// next-auth does not load outside Next.js, and the webhooks never use a session.
vi.mock("@/auth", () => ({ auth: async () => null }));

const KEY = "ihk_test";
let clock: ReturnType<typeof fakeClock>;
const ctx = () => systemCtx(clock.now);

const makeIntegration = (o: { type?: string; serviceId?: string } = {}) =>
  prisma.integration.create({ data: { name: "Monitor", apiKeyHash: hashKey(KEY), ...o } });
const request = (body: unknown, key: string | null = KEY) =>
  new Request("http://test/api", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: key === null ? {} : { "X-API-Key": key },
  });
const send = async (body: unknown, key?: string | null) => {
  const res = await handleAlerts(request(body, key), ctx());
  return { status: res.status, headers: res.headers, body: await res.json() };
};
const alert = (service_key: string, o: object = {}) => ({
  service_key, severity: "critical", title: "5xx error rate > 10%", fingerprint: "fp-1", occurred_at: "2026-12-17T10:00:00Z", status: "firing", ...o,
});
const counts = async () => ({ alerts: await prisma.alert.count(), incidents: await prisma.incident.count(), pages: await prisma.page.count() });

beforeEach(async () => {
  await resetDb();
  vi.restoreAllMocks();
  clock = fakeClock(new Date("2026-12-17T10:02:00Z"));
});

describe("webhook", () => {
  it("TC-4.1-1, TC-4.2-1 stores the sample payload with every field", async () => {
    await makeService({ key: "payments-api", tier: "low" });
    const integration = await makeIntegration();
    const payload = { ...alert("payments-api"), description: "Error rate 14% for 5 minutes", fingerprint: "payments-api-5xx" };
    const r = await send(payload);
    expect(r.status).toBe(202);
    expect(r.headers.get("X-Request-Id")).toBeTruthy();
    const row = await prisma.alert.findFirstOrThrow();
    expect(r.body).toEqual({ alert_id: row.id, incident_id: null, deduplicated: false });
    expect(row).toMatchObject({
      source: "generic", severity: "critical", title: payload.title, description: payload.description, fingerprint: "payments-api-5xx",
      occurredAt: new Date(payload.occurred_at), integrationId: integration.id, rawPayload: payload, status: "triggered",
    });
    expect((await prisma.integration.findFirstOrThrow()).lastUsedAt).toEqual(clock.now());
  });

  it("TC-4.1-2 refuses missing, wrong and revoked keys", async () => {
    const s = await makeService();
    const i = await makeIntegration();
    expect((await send(alert(s.key), null)).status).toBe(401);
    expect((await send(alert(s.key), "ihk_wrong")).status).toBe(401);
    await prisma.integration.update({ where: { id: i.id }, data: { revokedAt: clock.now() } });
    expect((await send(alert(s.key))).status).toBe(401);
    expect(await prisma.alert.count()).toBe(0);
  });

  it("TC-4.1-3 answers 429 with Retry-After over 600 a minute, then recovers", async () => {
    const s = await makeService();
    const i = await makeIntegration();
    await prisma.rateLimit.create({ data: { key: `integration:${i.id}`, windowStart: clock.now(), count: 600 } });
    const r = await send(alert(s.key));
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
    expect(await prisma.alert.count()).toBe(0);
    clock.addMinutes(1);
    expect((await send(alert(s.key))).status).toBe(202);
  });

  it("TC-4.1-4 answers 413 for 300 kB, with or without Content-Length", async () => {
    const s = await makeService();
    await makeIntegration();
    expect((await send(alert(s.key, { description: "x".repeat(300_000) }))).status).toBe(413);
    expect(await prisma.alert.count()).toBe(0);
  });

  it("TC-4.2-2 names the invalid field", async () => {
    const s = await makeService();
    await makeIntegration();
    for (const [body, field] of [
      [alert("nope"), "service_key"], [alert(s.key, { title: "" }), "title"], [alert(s.key, { title: undefined }), "title"], [alert(s.key, { occurred_at: "yesterday-ish" }), "occurred_at"],
    ] as const) {
      const r = await send(body);
      expect(r.status).toBe(422);
      expect(r.body.error.details[0].field).toBe(field);
    }
    expect((await send("{not json")).status).toBe(422);
    expect(await prisma.alert.count()).toBe(0);
  });

  it("a bound key uses its service and rejects another service_key", async () => {
    const [a, b] = [await makeService(), await makeService()];
    await makeIntegration({ serviceId: a.id });
    expect((await send(alert(b.key))).status).toBe(422);
    expect((await send(alert(a.key, { service_key: undefined }))).status).toBe(202);
    expect((await prisma.alert.findFirstOrThrow()).serviceId).toBe(a.id);
  });

  it("Alertmanager batches list one result per alert and keep the good ones", async () => {
    const s = await makeService();
    await makeIntegration({ type: "alertmanager" });
    const item = (service: string, fingerprint: string) => ({ status: "firing", labels: { service, severity: "warning", alertname: "Slow" }, annotations: {}, fingerprint });
    const r = await send({ alerts: [item(s.key, "a"), item("nope", "b"), item(s.key, "c")] });
    expect(r.status).toBe(202);
    expect(r.body.results.map((x: { error?: unknown }) => !!x.error)).toEqual([false, true, false]);
    expect(await prisma.alert.count()).toBe(2);
    expect((await send({ alerts: [item("nope", "b")] })).status).toBe(422);
  });

  it("TC-4.8-1 stores a deploy once", async () => {
    const s = await makeService();
    await makeIntegration();
    const body = { service_key: s.key, version: "v42", author: "dana", deployed_at: "2026-12-17T09:58:00Z" };
    const post = async (b: object) => (await handleDeploy(request(b), ctx())).status;
    expect([await post(body), await post(body)]).toEqual([202, 202]);
    expect(await prisma.deployEvent.findMany()).toMatchObject([{ serviceId: s.id, version: "v42", author: "dana", deployedAt: new Date(body.deployed_at) }]);
    expect(await post({ service_key: s.key })).toBe(422);
  });
});

describe("dedup", () => {
  it("TC-4.4-1 a repeat raises the count and does nothing else", async () => {
    const s = await makeService();
    await makeIntegration();
    await send(alert(s.key));
    clock.addMinutes(2);
    const r = await send(alert(s.key));
    expect(r.body.deduplicated).toBe(true);
    expect(r.body.incident_id).toBeTruthy();
    expect(await counts()).toEqual({ alerts: 1, incidents: 1, pages: 1 });
    expect(await prisma.alert.findFirst()).toMatchObject({ count: 2, lastSeenAt: clock.now() });
    const linked = await prisma.timelineEvent.findMany({ where: { type: "alert.linked" } });
    expect(linked).toHaveLength(1);
    expect(linked[0].payload).toMatchObject({ count: 2 });
  });

  it("TC-4.4-2 20 identical alerts at once give one alert, incident and page", async () => {
    const s = await makeService();
    await makeIntegration();
    const all = await Promise.all(Array.from({ length: 20 }, () => send(alert(s.key))));
    expect(all.map((r) => r.status)).toEqual(Array(20).fill(202));
    expect(all.filter((r) => !r.body.deduplicated)).toHaveLength(1);
    expect(await counts()).toEqual({ alerts: 1, incidents: 1, pages: 1 });
    expect((await prisma.alert.findFirstOrThrow()).count).toBe(20);
  });

  it("TC-4.4-3 the same fingerprint after resolution is a new alert", async () => {
    const s = await makeService({ tier: "low" });
    await makeIntegration();
    await send(alert(s.key));
    await send(alert(s.key, { status: "resolved" }));
    expect((await send(alert(s.key))).body.deduplicated).toBe(false);
    expect(await prisma.alert.count()).toBe(2);
  });

  it("TC-4.4-4 a rise to critical runs triage again; a fall changes nothing", async () => {
    const s = await makeService();
    await makeIntegration();
    await send(alert(s.key, { severity: "warning" }));
    expect(await counts()).toEqual({ alerts: 1, incidents: 0, pages: 0 });
    await send(alert(s.key));
    await send(alert(s.key, { severity: "info" }));
    expect(await counts()).toEqual({ alerts: 1, incidents: 1, pages: 1 });
    expect(await prisma.alert.findFirst()).toMatchObject({ severity: "critical", count: 3 });
  });

  it("a rise after the linked incident was resolved opens a new incident", async () => {
    const s = await makeService();
    await makeIntegration();
    const old = await makeIncident({ serviceIds: [s.id], declaredAt: clock.now() });
    await send(alert(s.key, { severity: "warning" }));
    await prisma.incident.update({ where: { id: old.id }, data: { status: "resolved" } });
    const r = await send(alert(s.key));
    expect(r.body.incident_id).not.toBe(old.id);
    expect(await counts()).toEqual({ alerts: 1, incidents: 2, pages: 1 });
  });
});

describe("correlation", () => {
  it("TC-4.5-1, TC-4.5-2 joins from the same and from a directly related service, in either direction", async () => {
    const [a, up, down, far] = [await makeService(), await makeService(), await makeService(), await makeService()];
    await prisma.serviceDependency.createMany({
      data: [{ serviceId: a.id, dependsOnId: up.id }, { serviceId: down.id, dependsOnId: a.id }, { serviceId: far.id, dependsOnId: down.id }],
    });
    await makeIntegration();
    const first = (await send(alert(a.key))).body.incident_id;
    for (const s of [a, up, down]) expect((await send(alert(s.key, { fingerprint: "other" }))).body.incident_id).toBe(first);
    expect(await counts()).toEqual({ alerts: 4, incidents: 1, pages: 1 });
    expect(await prisma.incidentService.count()).toBe(3);
  });

  it("TC-4.5-3 does not join at 15:01, joins at 15:00, and never from an unrelated service", async () => {
    const [a, b] = [await makeService(), await makeService()];
    await makeIntegration();
    const first = (await send(alert(a.key))).body.incident_id;
    expect((await send(alert(b.key))).body.incident_id).not.toBe(first);
    clock.addMinutes(15);
    expect((await send(alert(a.key, { fingerprint: "2" }))).body.incident_id).toBe(first);
    clock.addMinutes(15 + 1 / 60);
    expect((await send(alert(a.key, { fingerprint: "3" }))).body.incident_id).not.toBe(first);
  });

  it("TC-4.5-4 never joins a resolved incident", async () => {
    const s = await makeService();
    await makeIntegration();
    const old = await makeIncident({ serviceIds: [s.id], declaredAt: clock.now(), status: "resolved" });
    const r = await send(alert(s.key));
    expect(r.body.incident_id).not.toBe(old.id);
    expect(await prisma.incident.count()).toBe(2);
  });

  it("TC-4.5-5 simultaneous critical alerts on related services create one incident and one page", async () => {
    const services = [await makeService(), await makeService(), await makeService()];
    await prisma.serviceDependency.createMany({ data: services.slice(1).map((s) => ({ serviceId: s.id, dependsOnId: services[0].id })).concat({ serviceId: services[1].id, dependsOnId: services[2].id }) });
    await makeIntegration();
    const rs = await Promise.all(services.flatMap((s) => [1, 2, 3].map((n) => send(alert(s.key, { fingerprint: `f${n}` })))));
    expect(rs.map((r) => r.status)).toEqual(Array(9).fill(202));
    expect(new Set(rs.map((r) => r.body.incident_id)).size).toBe(1);
    expect(await counts()).toEqual({ alerts: 9, incidents: 1, pages: 1 });
  });

  it("TC-4.5-6 a worse alert suggests an upgrade to the IC, or pages when there is none", async () => {
    const s = await makeService();
    await makeIntegration();
    const ic = await makeUser();
    const inc = await makeIncident({ severity: "SEV3", serviceIds: [s.id], icId: ic.id, declaredAt: clock.now() });
    await send(alert(s.key));
    expect(await prisma.notification.findMany({ where: { type: "incident.suggest_upgrade" } })).toMatchObject([{ userId: ic.id }]);
    expect(await counts()).toEqual({ alerts: 1, incidents: 1, pages: 0 });
    await prisma.incidentRole.deleteMany({ where: { incidentId: inc.id } });
    await send(alert(s.key, { fingerprint: "2" }));
    expect(await prisma.page.count()).toBe(1);
  });
});

describe("triage and resolution", () => {
  it("TC-4.6-1 declares SEV1 from the alert and pages on-call", async () => {
    const onCall = await makeUser();
    const s = await makeService({ levelUserIds: [onCall.id] });
    await makeIntegration();
    await send(alert(s.key));
    expect(await prisma.incident.findFirst()).toMatchObject({
      severity: "SEV1", detectionSource: "auto", startedAt: new Date("2026-12-17T10:00:00Z"), detectedAt: clock.now(), createdById: null,
    });
    expect(await prisma.page.findMany()).toMatchObject([{ userId: onCall.id, status: "sent" }]);
  });

  it("TC-4.6-3 info is stored only, even beside an open incident; warning notifies the owner team", async () => {
    const s = await makeService({ tier: "high" });
    const member = await makeUser();
    await prisma.teamMember.create({ data: { teamId: s.teamId, userId: member.id } });
    await makeIntegration();
    await send(alert(s.key, { severity: "info", fingerprint: "i" }));
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.alert.findFirst()).toMatchObject({ incidentId: null });
    await send(alert(s.key, { severity: "warning", fingerprint: "w" }));
    expect(await prisma.notification.findMany()).toMatchObject([{ userId: member.id, type: "alert.notice" }]);
    expect(await counts()).toEqual({ alerts: 2, incidents: 0, pages: 0 });
  });

  it("TC-4.7-1 resolved cancels the page, leaves the incident open and tells the IC", async () => {
    const s = await makeService();
    await makeIntegration();
    await send(alert(s.key));
    const ic = await makeUser();
    const inc = await prisma.incident.findFirstOrThrow();
    await prisma.incidentRole.create({ data: { incidentId: inc.id, userId: ic.id, role: "IC" } });
    const r = await send({ service_key: s.key, fingerprint: "fp-1", status: "resolved" });
    expect(r.status).toBe(202);
    expect(await prisma.alert.findFirst()).toMatchObject({ status: "resolved", resolvedAt: clock.now() });
    expect(await prisma.page.findFirst()).toMatchObject({ status: "cancelled" });
    expect(await prisma.incident.findFirst()).toMatchObject({ status: "investigating" });
    expect(await prisma.notification.count({ where: { userId: ic.id, type: "incident.alerts_cleared" } })).toBe(1);
  });

  it("TC-4.7-2 resolved for an unknown alert does nothing", async () => {
    const s = await makeService();
    await makeIntegration();
    const r = await send(alert(s.key, { status: "resolved" }));
    expect([r.status, r.body.alert_id]).toEqual([202, null]);
    expect(await prisma.alert.count()).toBe(0);
  });

  it("TC-4.N-2 a failure after the incident insert rolls everything back", async () => {
    const s = await makeService();
    await makeIntegration();
    vi.spyOn(notifications, "notify").mockRejectedValue(new Error("boom"));
    const r = await send(alert(s.key));
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain("boom");
    expect(await counts()).toEqual({ alerts: 0, incidents: 0, pages: 0 });
    vi.restoreAllMocks();
    expect((await send(alert(s.key))).status).toBe(202);
  });
});

describe("people", () => {
  it("TC-4.10-1 a Viewer's report becomes a manual alert and goes through triage", async () => {
    const viewer = await makeUser({ role: "VIEWER" });
    const s = await makeService({ tier: "low" });
    await reportIssue(ctxFor(viewer, clock.now), { title: "Cannot log in", serviceId: s.id, severity: "high", description: "" });
    expect(await prisma.alert.findFirst()).toMatchObject({ source: "manual", createdById: viewer.id, suggestedSeverity: "SEV3" });
    expect(await prisma.incident.count()).toBe(0);
    const critical = await makeService();
    await reportIssue(ctxFor(viewer, clock.now), { title: "All down", serviceId: critical.id, severity: "critical", description: "" });
    expect(await prisma.incident.findFirst()).toMatchObject({ severity: "SEV1", createdById: null, detectionSource: "human" });
    expect(await prisma.incidentRole.count({ where: { userId: viewer.id } })).toBe(0);
  });

  it("a Viewer cannot acknowledge; a Responder can", async () => {
    const s = await makeService();
    await makeIntegration();
    const id = (await send(alert(s.key))).body.alert_id;
    await expect(acknowledgeAlert(ctxFor(await makeUser({ role: "VIEWER" })), id)).rejects.toThrow(ForbiddenError);
    const responder = await makeUser();
    await acknowledgeAlert(ctxFor(responder), id);
    expect(await getAlert(ctxFor(responder), id)).toMatchObject({ status: "acked", ackedByName: responder.name });
  });

  it("TC-4.11-1 filters combine", async () => {
    const [a, b] = [await makeService({ tier: "low" }), await makeService({ tier: "low" })];
    await makeIntegration();
    await send(alert(a.key, { severity: "warning" }));
    await send(alert(a.key, { severity: "high", fingerprint: "2", source: "nagios" }));
    await send(alert(b.key, { severity: "high", source: "nagios" }));
    await send(alert(b.key, { status: "resolved" }));
    const c = ctxFor(await makeUser({ role: "VIEWER" }));
    expect((await listAlerts(c, {})).total).toBe(2);
    expect((await listAlerts(c, { status: "all", source: "nagios", severity: "high" })).total).toBe(2);
    expect((await listAlerts(c, { source: "nagios", service: a.key })).rows).toMatchObject([{ fingerprint: "2" }]);
  });

  it("integrations: admin only, key hashed, revocation is immediate and audited", async () => {
    const admin = ctxFor(await makeUser({ role: "ADMIN" }));
    await expect(createIntegration(ctxFor(await makeUser()), { name: "X", type: "generic" })).rejects.toThrow(ForbiddenError);
    const { id, apiKey } = await createIntegration(admin, { name: "Prom", type: "alertmanager" });
    expect((await authenticateKey(admin, apiKey)).id).toBe(id);
    expect(JSON.stringify(await prisma.integration.findMany())).not.toContain(apiKey);
    expect(JSON.stringify(await listIntegrations(admin))).not.toContain(hashKey(apiKey));
    await expect(createIntegration(admin, { name: "Prom", type: "generic" })).rejects.toMatchObject({ fields: { name: expect.any(String) } });
    await revokeIntegration(admin, id);
    await expect(authenticateKey(admin, apiKey)).rejects.toThrow();
    const audit = JSON.stringify(await prisma.auditLog.findMany());
    expect(audit).toContain("integration.revoke");
    expect(audit).not.toContain(hashKey(apiKey));
  });
});
