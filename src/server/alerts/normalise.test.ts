import { describe, expect, it } from "vitest";
import { adapt, cleanTime, hashFingerprint, mapSeverity, normalise } from "./normalise";
import { triage } from "./triage";

const now = new Date("2026-12-17T10:00:00Z");
const first = (type: string, body: unknown) => {
  const { items } = adapt(type, body);
  return normalise(items[0].alert, { now, source: type, raw: items[0].raw });
};

describe("normalise", () => {
  it("TC-4.2-3 stable hash, clock errors become now, unknown severity becomes warning", () => {
    expect(hashFingerprint("api", "Down")).toBe(hashFingerprint("api", "Down"));
    expect(hashFingerprint("api", "Down")).not.toBe(hashFingerprint("web", "Down"));
    expect(cleanTime(new Date("2026-12-17T10:05:01Z"), now)).toEqual(now);
    expect(cleanTime(new Date("2026-12-17T10:04:59Z"), now)).toEqual(new Date("2026-12-17T10:04:59Z"));
    expect(cleanTime(undefined, now)).toEqual(now);
    expect([mapSeverity("CRITICAL"), mapSeverity("purple"), mapSeverity("constructor")]).toEqual(["critical", "warning", "warning"]);
  });

  it("TC-4.3-1 Alertmanager and Grafana", () => {
    const body = {
      version: "4", status: "firing",
      alerts: [{
        status: "firing", labels: { alertname: "HighErrorRate", service: "payments-api", severity: "critical" },
        annotations: { summary: "5xx above 10%", description: "14% for 5m" }, startsAt: "2026-12-17T09:58:00Z", endsAt: "0001-01-01T00:00:00Z", fingerprint: "c0ffee",
      }],
    };
    for (const type of ["alertmanager", "grafana"])
      expect(first(type, body)).toMatchObject({
        source: type, serviceKey: "payments-api", severity: "critical", title: "5xx above 10%", description: "14% for 5m", fingerprint: "c0ffee",
        occurredAt: new Date("2026-12-17T09:58:00Z"), resolved: false,
      });
    expect(first("grafana", { alerts: [{ ...body.alerts[0], status: "resolved" }] }).resolved).toBe(true);
  });

  it("TC-4.3-1 Datadog", () => {
    const body = { title: "[P1] [Triggered] CPU high", body: "CPU 99%", alert_id: "123", alert_type: "error", alert_transition: "Triggered", date: "1797501480000", tags: "env:prod,service:checkout" };
    expect(first("datadog", body)).toMatchObject({
      serviceKey: "checkout", severity: "high", title: "CPU high", fingerprint: "123", occurredAt: new Date(1797501480000), resolved: false,
    });
    expect(first("datadog", { ...body, alert_transition: "Recovered", alert_type: "success" })).toMatchObject({ resolved: true, fingerprint: "123" });
  });

  it("TC-4.3-1 Sentry", () => {
    const body = { action: "created", data: { issue: { id: "77", title: "TypeError: x is undefined", culprit: "cart.js", level: "fatal", project: { slug: "web-store" }, lastSeen: "2026-12-17T09:59:00Z" } } };
    expect(first("sentry", body)).toMatchObject({ serviceKey: "web-store", severity: "critical", title: "TypeError: x is undefined", fingerprint: "sentry-77", resolved: false });
    expect(first("sentry", { ...body, action: "resolved" }).resolved).toBe(true);
    expect(() => adapt("sentry", { data: {} })).toThrow();
  });
});

it("TC-4.6-2 every severity, tier and customer-facing combination", () => {
  const rule = (severity: "critical" | "high" | "warning" | "info") =>
    (["critical", "high", "low"] as const).flatMap((tier) => [true, false].map((customerFacing) => triage({ severity, tier, customerFacing }).rule));
  //                              critical  high    low     (customer-facing, not)
  expect(rule("critical")).toEqual([1, 2, 2, 2, 2, 2]);
  expect(rule("high")).toEqual([2, 2, 3, 3, 3, 3]);
  expect(rule("warning")).toEqual([5, 5, 3, 3, 3, 3]);
  expect(rule("info")).toEqual([4, 4, 4, 4, 4, 4]);
  expect(triage({ severity: "critical", tier: "critical", customerFacing: true })).toMatchObject({ action: "declare", severity: "SEV1" });
  expect(triage({ severity: "high", tier: "critical", customerFacing: true })).toMatchObject({ action: "page", severity: "SEV2" });
  expect(triage({ severity: "warning", tier: "low", customerFacing: false })).toMatchObject({ action: "notice", severity: "SEV3" });
  expect(triage({ severity: "warning", tier: "critical", customerFacing: false })).toMatchObject({ action: "notice", severity: null });
});
