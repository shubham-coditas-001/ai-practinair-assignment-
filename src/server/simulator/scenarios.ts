/** Safe to import in client code: no secrets and no server modules. */
export type AlertPayload = {
  service_key: string;
  severity: "critical" | "high" | "warning" | "info";
  title: string;
  description?: string;
  fingerprint: string;
  status: "firing" | "resolved";
  occurred_at?: string;
};
export type DeployPayload = { service_key: string; version: string; author: string; deployed_at?: string };
export type SimRequest = { kind: "alert"; payload: AlertPayload } | { kind: "deploy"; payload: DeployPayload };
export const ENDPOINT = { alert: "/api/v1/alerts", deploy: "/api/v1/events/deploy" } as const;

const PAYMENTS: AlertPayload = {
  service_key: "payments-api", severity: "critical", title: "Payments API 5xx rate above 25%",
  description: "Simulated: more than a quarter of requests fail.", fingerprint: "sim-payments-5xx", status: "firing",
};
const CHECKOUT: AlertPayload = {
  service_key: "checkout-web", severity: "high", title: "Checkout latency above 5 s",
  description: "Simulated: the payment step is slow.", fingerprint: "sim-checkout-latency", status: "firing",
};
const REPORTS: AlertPayload = {
  service_key: "internal-reports", severity: "warning", title: "Report job slower than usual",
  description: "Simulated: the nightly job is behind.", fingerprint: "sim-reports-slow", status: "firing",
};
const DEPLOY: SimRequest = { kind: "deploy", payload: { service_key: "payments-api", version: "v9.0.0-sim", author: "Simulator" } };
const alert = (payload: AlertPayload): SimRequest => ({ kind: "alert", payload });
const resolved = (a: AlertPayload) => alert({ ...a, status: "resolved" });

export type Scenario = { id: string; title: string; summary: string; expected: string; steps: SimRequest[] };
export const SCENARIOS: Scenario[] = [
  { id: "payments-outage", title: "Payments outage", summary: "A deploy, then critical 5xx errors on the Payments API.", expected: "A SEV1 is declared, the person on call is paged, and the deploy shows as a possible cause.", steps: [DEPLOY, alert(PAYMENTS)] },
  { id: "repeat", title: "Repeat alert", summary: "The same payments alert five times.", expected: "The count rises. No new incident and no new page.", steps: Array.from({ length: 5 }, () => alert(PAYMENTS)) },
  { id: "cascade", title: "Cascade", summary: "The payments outage, then slow checkout.", expected: "Both alerts are on one incident, because checkout depends on payments.", steps: [DEPLOY, alert(PAYMENTS), alert(CHECKOUT)] },
  { id: "minor", title: "Minor warning", summary: "A warning on Internal Reports.", expected: "An in-app notice. Nobody is paged.", steps: [alert(REPORTS)] },
  { id: "recovery", title: "Recovery", summary: "“Resolved” for every alert above.", expected: "The alerts are resolved. The incident stays open until a person resolves it.", steps: [resolved(PAYMENTS), resolved(CHECKOUT), resolved(REPORTS)] },
];
