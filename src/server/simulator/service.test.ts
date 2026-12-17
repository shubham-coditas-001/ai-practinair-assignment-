import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { handleAlerts, handleDeploy } from "@/server/alerts/webhook";
import { ctxFor, makeUser, resetDb } from "@/test/helpers";
import { SCENARIOS } from "./scenarios";
import { seed } from "./seed";
import { sendSimulated } from "./service";

vi.mock("@/auth", () => ({ auth: async () => null }));

/** Serves the real webhook handlers over HTTP, so the test covers the same path as the app. */
describe("simulator", () => {
  let server: Server;
  const appUrl = process.env.APP_URL;
  beforeAll(async () => {
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const request = new Request(`http://localhost${req.url}`, {
        method: "POST", headers: { "x-api-key": String(req.headers["x-api-key"] ?? ""), "content-type": "application/json" }, body: Buffer.concat(chunks),
      });
      const r = await (req.url === "/api/v1/events/deploy" ? handleDeploy(request) : handleAlerts(request));
      res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    process.env.APP_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    process.env.APP_URL = appUrl;
    await new Promise((done) => server.close(done));
  });
  beforeEach(async () => {
    process.env.SIMULATOR_ENABLED = "true";
    await resetDb();
    await seed(prisma, { env: { SEED_PASSWORD: "demo-password-for-tests", AUTH_SECRET: process.env.AUTH_SECRET } });
  });
  const admin = async () => ctxFor(await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } }));
  const run = async (id: string) => {
    const ctx = await admin();
    const out = [];
    for (const step of SCENARIOS.find((s) => s.id === id)!.steps) out.push(await sendSimulated(ctx, step));
    return out;
  };
  const open = () => prisma.incident.findMany({ where: { status: { not: "resolved" } }, include: { alerts: true } });

  it("TC-14.1-2 the cascade puts both alerts on one SEV1; repeats only count; recovery leaves it open", async () => {
    const cascade = await run("cascade");
    expect(cascade.map((r) => r.status)).toEqual([202, 202, 202]);
    const [incident, ...others] = await open();
    expect(others).toEqual([]);
    expect(incident).toMatchObject({ severity: "SEV1", number: cascade[1].incidentNumber });
    expect(incident.alerts).toHaveLength(2);
    expect(await prisma.deployEvent.count({ where: { version: "v9.0.0-sim" } })).toBe(1);
    const pages = await prisma.page.count();

    expect((await run("repeat")).every((r) => r.deduplicated)).toBe(true);
    expect(await prisma.page.count()).toBe(pages);
    expect((await prisma.alert.findFirstOrThrow({ where: { fingerprint: "sim-payments-5xx" } })).count).toBe(6);

    await run("recovery");
    const [still] = await open();
    expect(still.alerts.every((a) => a.status === "resolved")).toBe(true);
  }, 60_000);

  it("the minor warning pages nobody", async () => {
    const pages = await prisma.page.count();
    expect((await run("minor"))[0]).toMatchObject({ status: 202, incidentNumber: null });
    expect(await prisma.page.count()).toBe(pages);
  }, 60_000);

  it("TC-14.1-3 a revoked key makes it fail with 401", async () => {
    await prisma.integration.update({ where: { name: "Simulator" }, data: { revokedAt: new Date() } });
    expect((await run("minor"))[0]).toMatchObject({ status: 401, alertId: null });
    expect(await prisma.alert.count({ where: { fingerprint: "sim-reports-slow" } })).toBe(0);
  });

  it("TC-14.1-4 Responders and Viewers are refused; with the flag off Admins get 404", async () => {
    const step = SCENARIOS[0].steps[0];
    for (const role of ["RESPONDER", "VIEWER"] as const)
      await expect(sendSimulated(ctxFor(await makeUser({ role })), step)).rejects.toMatchObject({ status: 403 });
    process.env.SIMULATOR_ENABLED = "false";
    await expect(sendSimulated(await admin(), step)).rejects.toMatchObject({ status: 404 });
    expect(await prisma.deployEvent.count({ where: { version: "v9.0.0-sim" } })).toBe(0);
  });
});
