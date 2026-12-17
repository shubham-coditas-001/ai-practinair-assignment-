import type { Session } from "next-auth";
import type { User } from "@prisma/client";
import { beforeEach, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { GET } from "@/app/api/stream/incidents/[id]/route";
import { prisma } from "@/lib/db";
import { emitHint } from "@/lib/realtime";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { getBlastRadius, getHomeOverview, getIncidentByNumber, getPossibleCauses, getSimilarIncidents } from "./service";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
const signedIn = (session: Session | null) => vi.mocked(auth as unknown as () => Promise<Session | null>).mockResolvedValue(session);

const START = new Date("2026-12-17T10:00:00Z");
const clock = fakeClock(START);
const hours = (h: number) => new Date(START.getTime() + h * 3600_000);
let user: User;
const ctx = () => ctxFor(user, clock.now);
beforeEach(async () => {
  await resetDb();
  clock.set(hours(1));
  user = await makeUser();
});
const deploy = (serviceId: string, version: string, deployedAt: Date) => prisma.deployEvent.create({ data: { serviceId, version, author: "dkumar", deployedAt } });

it("TC-7.2-1 lists deploys of affected services from 24 h before the start", async () => {
  const [svc, other] = [await makeService(), await makeService()];
  const incident = await makeIncident({ declaredAt: START, serviceIds: [svc.id] });
  await deploy(svc.id, "v2", hours(-2));
  await deploy(svc.id, "v3", hours(-0.2));
  await deploy(svc.id, "v1", hours(-25));
  await deploy(other.id, "x1", hours(-2));
  const causes = await getPossibleCauses(ctx(), incident.id);
  expect(causes.map((c) => [c.version, c.shortlyBefore])).toEqual([["v3", true], ["v2", false]]);
});

it("TC-7.2-2 lists the same deploys a week later", async () => {
  const svc = await makeService();
  const incident = await makeIncident({ declaredAt: START, serviceIds: [svc.id], status: "resolved", resolvedAt: hours(1) });
  await deploy(svc.id, "v2", hours(-2));
  const before = await getPossibleCauses(ctx(), incident.id);
  clock.set(hours(24 * 7));
  await deploy(svc.id, "v9", hours(24 * 6));
  expect(before).toHaveLength(1);
  expect(await getPossibleCauses(ctx(), incident.id)).toEqual(before);
});

it("TC-7.3-1 shows upstream and downstream services with their health", async () => {
  const [web, api, db] = [await makeService({ name: "web" }), await makeService({ name: "api" }), await makeService({ name: "db" })];
  await prisma.serviceDependency.createMany({ data: [{ serviceId: web.id, dependsOnId: api.id }, { serviceId: api.id, dependsOnId: db.id }] });
  const incident = await makeIncident({ serviceIds: [api.id] });
  await makeIncident({ severity: "SEV1", serviceIds: [db.id] });
  expect(await getBlastRadius(ctx(), incident.id)).toMatchObject({ upstream: [{ name: "db", health: "outage" }], downstream: [{ name: "web", health: "operational" }] });
});

it("TC-7.5-1 ranks a shared service above text matches and leaves out open incidents", async () => {
  const svc = await makeService();
  const me = await makeIncident({ title: "Payments failing at checkout", serviceIds: [svc.id] });
  const past = { status: "resolved" as const, resolvedAt: hours(-48) };
  const text = await makeIncident({ title: "Payments failing at checkout", ...past });
  const shared = await makeIncident({ title: "Disk full", serviceIds: [svc.id], ...past });
  await makeIncident({ title: "Login emails delayed", ...past });
  await makeIncident({ title: "Payments failing at checkout", serviceIds: [svc.id] });
  expect((await getSimilarIncidents(ctx(), me.id)).map((i) => [i.number, i.sharedService])).toEqual([[shared.number, true], [text.number, false]]);
});

it("TC-7.7-1 home lists active incidents by severity with IC and overdue updates", async () => {
  await makeIncident({ severity: "SEV3", title: "minor" });
  await makeIncident({ severity: "SEV1", title: "major", icId: user.id, nextUpdateDueAt: hours(0) });
  await makeIncident({ severity: "SEV1", title: "old", status: "resolved", resolvedAt: hours(-47) });
  const home = await getHomeOverview(ctx());
  expect(home.incidents.map((i) => [i.title, i.ic, i.updateOverdue])).toEqual([["major", user.name, true], ["minor", null, false]]);
  expect(home.daysSinceMajor).toBe(2);
});

it("FR-7.1 an unknown, invalid or deleted incident number gives null", async () => {
  const gone = await makeIncident({ deletedAt: START });
  for (const n of [gone.number, 999, NaN, 1.5, 1e12]) expect(await getIncidentByNumber(ctx(), n)).toBeNull();
});

const open = (id: string, signal?: AbortSignal) => GET(new Request("http://x/api", { signal }), { params: Promise.resolve({ id }) });

it("TC-7.6-3 the stream returns 401 without a session and 404 for an unknown incident", async () => {
  signedIn(null);
  expect((await open(crypto.randomUUID())).status).toBe(401);
  signedIn({ user: { id: user.id }, expires: hours(9999).toISOString() });
  expect((await open("nope")).status).toBe(404);
});

it("TC-7.6-1 the stream sends hints of its own incident only", async () => {
  const [mine, other] = [await makeIncident(), await makeIncident()];
  signedIn({ user: { id: user.id }, expires: hours(99999).toISOString() });
  const abort = new AbortController();
  const res = await open(mine.id, abort.signal);
  expect(res.headers.get("content-type")).toBe("text/event-stream");
  await emitHint(prisma, { incidentId: other.id, type: "other" });
  await emitHint(prisma, { incidentId: mine.id, type: "task.created" });
  const reader = res.body!.getReader();
  let text = "";
  while (!text.includes("task.created")) text += new TextDecoder().decode((await reader.read()).value);
  expect(text).toContain("event: ready");
  expect(text).not.toContain("other");
  abort.abort();
  expect((await reader.read()).done).toBe(true);
});
