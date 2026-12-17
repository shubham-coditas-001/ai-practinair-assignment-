import { beforeEach, expect, it } from "vitest";
import { systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { fakeClock, makeService, resetDb } from "@/test/helpers";
import { isPublicAddress, probe, runUptimeChecks } from "./uptime";

beforeEach(resetDb);

it("TC-4.9-1 the third failure raises one alert and recovery resolves it", async () => {
  await makeService({ tier: "low", healthUrl: "https://example.com/health" });
  const clock = fakeClock();
  const run = async (error: string | null) => {
    await runUptimeChecks(systemCtx(clock.now), async () => error);
    clock.addMinutes(1);
    return prisma.alert.findMany({ select: { status: true, source: true } });
  };
  expect(await run("HTTP 500")).toEqual([]);
  expect(await run("HTTP 500")).toEqual([]);
  expect(await run("HTTP 500")).toEqual([{ status: "triggered", source: "uptime" }]);
  expect(await run("HTTP 500")).toHaveLength(1);
  expect(await run(null)).toEqual([{ status: "resolved", source: "uptime" }]);
  expect(await run(null)).toHaveLength(1);
});

it("two workers in the same minute count one failure", async () => {
  await makeService({ healthUrl: "https://example.com/health" });
  const ctx = systemCtx(fakeClock().now);
  await Promise.all([1, 2].map(() => runUptimeChecks(ctx, async () => "down")));
  expect((await prisma.uptimeState.findFirstOrThrow()).consecutiveFailures).toBe(1);
});

it("TC-4.9-2 refuses private, loopback and metadata addresses", async () => {
  for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "192.168.1.1", "172.20.0.1", "0.0.0.0", "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "fd00::1", "fe80::1", "2002:7f00:1::"])
    expect(isPublicAddress(ip), ip).toBe(false);
  for (const ip of ["8.8.8.8", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
  for (const url of ["http://127.0.0.1:1/", "http://2130706433/", "http://[::1]/", "http://localhost/", "http://169.254.169.254/latest/meta-data", "file:///etc/passwd"])
    expect(await probe(url), url).toMatch(/private or reserved|Only http/);
});
