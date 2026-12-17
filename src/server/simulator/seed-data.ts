import type { AlertSeverity, DetectionSource, IncidentSeverity, IncidentStatus, ServiceTier, SystemRole } from "@prisma/client";

/** Everyone is fictional. Responders belong to the team named here. */
export const USERS: { name: string; email: string; role: SystemRole; team?: string }[] = [
  { name: "Avery Admin", email: "admin@example.com", role: "ADMIN" },
  { name: "Priya Nair", email: "priya@example.com", role: "RESPONDER", team: "Payments" },
  { name: "Marcus Cole", email: "marcus@example.com", role: "RESPONDER", team: "Payments" },
  { name: "Lena Fischer", email: "lena@example.com", role: "RESPONDER", team: "Platform" },
  { name: "Diego Ramos", email: "diego@example.com", role: "RESPONDER", team: "Platform" },
  { name: "Hana Sato", email: "hana@example.com", role: "RESPONDER", team: "Web" },
  { name: "Tom Okafor", email: "tom@example.com", role: "RESPONDER", team: "Web" },
  { name: "Vera Viewer", email: "viewer@example.com", role: "VIEWER" },
  { name: "Sam Support", email: "support@example.com", role: "VIEWER" },
];

export const TEAMS = ["Payments", "Platform", "Web"];

export const SERVICES: {
  key: string; name: string; description: string; team: string; tier: ServiceTier; customerFacing: boolean; dependsOn?: string[];
}[] = [
  { key: "payments-api", name: "Payments API", description: "Takes card payments and refunds.", team: "Payments", tier: "critical", customerFacing: true },
  { key: "checkout-web", name: "Checkout", description: "The checkout pages of the shop.", team: "Web", tier: "critical", customerFacing: true, dependsOn: ["payments-api"] },
  { key: "auth-service", name: "Auth Service", description: "Sign-in and session tokens for every product.", team: "Platform", tier: "critical", customerFacing: false },
  { key: "search-api", name: "Search API", description: "Product search and suggestions.", team: "Platform", tier: "high", customerFacing: true },
  { key: "internal-reports", name: "Internal Reports", description: "Nightly finance and operations reports.", team: "Platform", tier: "low", customerFacing: false },
];

/** For display. The engine applies the same five rules in order (MOD-04 spec, first match wins). */
export const TRIAGE_RULES = [
  { name: "Critical alert on a critical customer-facing service", conditions: { severity: ["critical"], tier: ["critical"], customerFacing: true }, outcome: { action: "declare", severity: "SEV1", page: true } },
  { name: "Critical alert, or high on a critical service", conditions: { any: [{ severity: ["critical"] }, { severity: ["high"], tier: ["critical"] }] }, outcome: { action: "page", suggestedSeverity: "SEV2", page: true } },
  { name: "High or warning on a non-critical service", conditions: { severity: ["high", "warning"], tier: ["high", "low"] }, outcome: { action: "notify", suggestedSeverity: "SEV3", page: false } },
  { name: "Info alert", conditions: { severity: ["info"] }, outcome: { action: "store", page: false } },
  { name: "Anything else", conditions: {}, outcome: { action: "notify", page: false } },
];

export const TEMPLATES: { status: IncidentStatus; name: string; body: string }[] = [
  { status: "investigating", name: "Investigating", body: "We are investigating a problem with {{service}}. Impact: {{impact}}. Next update: {{next_update}}." },
  { status: "identified", name: "Identified", body: "We have found the cause of the problem with {{service}} and are working on a fix. Impact: {{impact}}. Next update: {{next_update}}." },
  { status: "monitoring", name: "Monitoring", body: "A fix for {{service}} is in place and we are watching it. Impact so far: {{impact}}. Next update: {{next_update}}." },
  { status: "resolved", name: "Resolved", body: "The problem with {{service}} is resolved. Impact was: {{impact}}. Next update: {{next_update}}." },
];

export type Past = {
  daysAgo: number;
  title: string;
  severity: IncidentSeverity;
  services: string[];
  source: DetectionSource;
  /** Minutes: start to detect, page to ack, declare to mitigate, mitigate to resolve. */
  ttd: number; tta: number; ttm: number; settle: number;
  cause: string; category: string; impact: string; fix: string;
  /** A deploy shortly before the start. */
  deploy?: boolean;
  /** The first person did not answer. */
  escalated?: boolean;
  /** How many status updates were missed. */
  missedUpdates?: number;
  alertSeverity?: AlertSeverity;
  postmortem?: "on_time" | "late" | "overdue" | "draft";
  followUps?: { title: string; state: "done" | "done_late" | "open" | "overdue" }[];
};

/** Oldest first, so incident numbers follow time. */
export const HISTORY: Past[] = [
  { daysAgo: 88, title: "Card payments failing with 5xx errors", severity: "SEV1", services: ["payments-api", "checkout-web"], source: "auto", ttd: 3, tta: 4, ttm: 47, settle: 25, deploy: true, cause: "A release reduced the database connection pool from 50 to 5.", category: "Code change", impact: "About 30% of card payments failed", fix: "Rolled back the release and restored the pool size.", postmortem: "on_time", followUps: [{ title: "Alert when the connection pool is over 80% used", state: "done" }, { title: "Review pool size in the release checklist", state: "done" }] },
  { daysAgo: 84, title: "Search results slow during the sale", severity: "SEV3", services: ["search-api"], source: "auto", ttd: 6, tta: 0, ttm: 65, settle: 40, cause: "Traffic was three times the usual level.", category: "Capacity", impact: "Search took up to 6 seconds", fix: "Added two search nodes." },
  { daysAgo: 79, title: "Sign-in fails for some users", severity: "SEV2", services: ["auth-service"], source: "auto", ttd: 5, tta: 6, ttm: 52, settle: 30, cause: "An expired certificate on one node.", category: "Configuration change", impact: "One in eight sign-ins failed", fix: "Renewed the certificate and replaced the node.", postmortem: "on_time", followUps: [{ title: "Renew internal certificates automatically", state: "done_late" }] },
  { daysAgo: 74, title: "Nightly finance report missing", severity: "SEV4", services: ["internal-reports"], source: "human", ttd: 180, tta: 0, ttm: 90, settle: 30, cause: "The export job ran out of disk space.", category: "Capacity", impact: "Finance received the report late", fix: "Cleared old exports and ran the job again." },
  { daysAgo: 70, title: "Checkout page does not load on Safari", severity: "SEV2", services: ["checkout-web"], source: "customer", ttd: 42, tta: 5, ttm: 61, settle: 20, deploy: true, cause: "A script used a feature that older Safari versions lack.", category: "Code change", impact: "Safari customers could not pay", fix: "Rolled back the checkout release.", postmortem: "late", followUps: [{ title: "Run checkout browser tests on Safari", state: "done" }] },
  { daysAgo: 65, title: "Refunds delayed", severity: "SEV3", services: ["payments-api"], source: "human", ttd: 55, tta: 0, ttm: 120, settle: 35, cause: "The payment provider slowed down its refund endpoint.", category: "Dependency failure", impact: "Refunds arrived up to two hours late", fix: "Retried the refund queue after the provider recovered." },
  { daysAgo: 61, title: "Payments time out at the provider", severity: "SEV1", services: ["payments-api", "checkout-web"], source: "auto", ttd: 2, tta: 9, ttm: 74, settle: 30, escalated: true, missedUpdates: 1, cause: "The card provider had an outage in one region.", category: "Dependency failure", impact: "Half of all card payments timed out", fix: "Moved traffic to the provider's second region.", postmortem: "on_time", followUps: [{ title: "Switch provider region automatically", state: "done_late" }, { title: "Show a clear message when card payments are down", state: "done" }] },
  { daysAgo: 57, title: "Search suggestions are empty", severity: "SEV3", services: ["search-api"], source: "human", ttd: 35, tta: 0, ttm: 38, settle: 15, deploy: true, cause: "A release pointed suggestions at an empty index.", category: "Code change", impact: "No suggestions while typing", fix: "Pointed suggestions back at the live index." },
  { daysAgo: 52, title: "Session tokens rejected after key change", severity: "SEV2", services: ["auth-service"], source: "auto", ttd: 4, tta: 3, ttm: 33, settle: 25, cause: "The new signing key reached only half of the nodes.", category: "Configuration change", impact: "Some users were signed out", fix: "Distributed the key to all nodes.", postmortem: "on_time", followUps: [{ title: "Check key distribution before activating a key", state: "done" }] },
  { daysAgo: 47, title: "Report dashboard shows old numbers", severity: "SEV4", services: ["internal-reports"], source: "human", ttd: 240, tta: 0, ttm: 75, settle: 20, cause: "The cache was never cleared after an import.", category: "Code change", impact: "Managers saw yesterday's numbers", fix: "Cleared the cache and added it to the import." },
  { daysAgo: 43, title: "Checkout slow at the payment step", severity: "SEV2", services: ["checkout-web", "payments-api"], source: "auto", ttd: 7, tta: 4, ttm: 58, settle: 35, missedUpdates: 1, cause: "A missing database index made payment lookups slow.", category: "Code change", impact: "The payment step took up to 12 seconds", fix: "Added the index.", postmortem: "on_time", followUps: [{ title: "Test payment queries with production-sized data", state: "overdue" }] },
  { daysAgo: 38, title: "Search unavailable for ten minutes", severity: "SEV3", services: ["search-api"], source: "auto", ttd: 2, tta: 0, ttm: 12, settle: 20, cause: "All nodes restarted at the same time.", category: "Configuration change", impact: "Search returned errors", fix: "Restarted the nodes one by one." },
  { daysAgo: 33, title: "Double charges on retry", severity: "SEV1", services: ["payments-api"], source: "customer", ttd: 38, tta: 3, ttm: 66, settle: 45, deploy: true, cause: "A release dropped the idempotency key on retries.", category: "Code change", impact: "412 customers were charged twice", fix: "Rolled back and refunded every duplicate charge.", postmortem: "on_time", followUps: [{ title: "Add a contract test for idempotency keys", state: "done" }, { title: "Alert on duplicate charges", state: "overdue" }] },
  { daysAgo: 27, title: "Sign-in page slow", severity: "SEV3", services: ["auth-service"], source: "auto", ttd: 5, tta: 0, ttm: 44, settle: 20, cause: "Password hashing used all CPU during a traffic peak.", category: "Capacity", impact: "Sign-in took up to 8 seconds", fix: "Added two nodes." },
  { daysAgo: 23, title: "Checkout totals wrong for some discounts", severity: "SEV2", services: ["checkout-web"], source: "human", ttd: 48, tta: 4, ttm: 49, settle: 25, deploy: true, cause: "A release applied stacked discounts twice.", category: "Code change", impact: "About 900 orders had a wrong total", fix: "Turned off stacked discounts, then fixed the rule.", postmortem: "late", followUps: [{ title: "Add tests for stacked discounts", state: "done" }, { title: "Compare order totals before and after a release", state: "open" }] },
  { daysAgo: 18, title: "Search index out of date", severity: "SEV3", services: ["search-api"], source: "human", ttd: 90, tta: 0, ttm: 55, settle: 25, cause: "The index job stopped after a malformed product record.", category: "Code change", impact: "New products did not appear in search", fix: "Skipped the bad record and ran the job again." },
  { daysAgo: 14, title: "Card payments failing for one bank", severity: "SEV2", services: ["payments-api"], source: "auto", ttd: 6, tta: 7, ttm: 41, settle: 30, escalated: true, cause: "The bank changed its 3-D Secure endpoint.", category: "Dependency failure", impact: "Customers of one bank could not pay", fix: "Updated the endpoint.", postmortem: "overdue", followUps: [{ title: "Subscribe to bank change notices", state: "overdue" }] },
  { daysAgo: 9, title: "Report export stuck", severity: "SEV4", services: ["internal-reports"], source: "human", ttd: 120, tta: 0, ttm: 60, settle: 15, cause: "A lock was left behind by a stopped job.", category: "Code change", impact: "Two exports arrived late", fix: "Removed the lock." },
  { daysAgo: 5, title: "Checkout returns errors after release", severity: "SEV1", services: ["checkout-web", "payments-api"], source: "auto", ttd: 2, tta: 2, ttm: 28, settle: 25, deploy: true, cause: "A release read a setting that did not exist in production.", category: "Code change", impact: "One in three checkouts failed", fix: "Rolled back the release.", postmortem: "draft", followUps: [{ title: "Fail the deploy when a setting is missing", state: "open" }, { title: "Release checkout to 5% of traffic first", state: "open" }] },
  { daysAgo: 2, title: "Intermittent sign-in errors", severity: "SEV2", services: ["auth-service"], source: "auto", ttd: 4, tta: 3, ttm: 36, settle: 20, cause: "One node kept a stale connection to the user database.", category: "Configuration change", impact: "About 4% of sign-ins failed once", fix: "Restarted the node and lowered the connection lifetime.", postmortem: "draft", followUps: [{ title: "Remove unhealthy nodes automatically", state: "open" }] },
];
