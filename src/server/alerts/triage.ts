import type { AlertSeverity, IncidentSeverity, ServiceTier } from "@prisma/client";

export type TriageInput = { severity: AlertSeverity; tier: ServiceTier; customerFacing: boolean };
export type TriageResult = {
  rule: 1 | 2 | 3 | 4 | 5;
  action: "declare" | "page" | "notice" | "store";
  /** Severity to declare (rule 1) or to suggest. */
  severity: IncidentSeverity | null;
  reason: string;
};

/** The rules in order, for display on /admin/triage. triage() below decides. */
export const TRIAGE_RULES = [
  { position: 1, condition: "Critical alert on a critical-tier, customer-facing service", outcome: "Declare SEV1 and page on-call" },
  { position: 2, condition: "Critical alert, or high alert on a critical-tier service", outcome: "Page on-call, suggest SEV2" },
  { position: 3, condition: "High or warning alert on a service that is not critical-tier", outcome: "In-app notice, suggest SEV3" },
  { position: 4, condition: "Info alert", outcome: "Store only" },
  { position: 5, condition: "Anything else", outcome: "In-app notice" },
] as const;

/** First match wins (FR-4.6, D-05). */
export function triage({ severity, tier, customerFacing }: TriageInput): TriageResult {
  const criticalTier = tier === "critical";
  if (severity === "critical" && criticalTier && customerFacing)
    return { rule: 1, action: "declare", severity: "SEV1", reason: "Rule 1: critical alert on a critical, customer-facing service. Declared SEV1 and paged on-call." };
  if (severity === "critical" || (severity === "high" && criticalTier))
    return {
      rule: 2, action: "page", severity: "SEV2",
      reason: `Rule 2: ${severity === "critical" ? "critical alert" : "high alert on a critical service"}. Paged on-call, SEV2 suggested.`,
    };
  if ((severity === "high" || severity === "warning") && !criticalTier)
    return { rule: 3, action: "notice", severity: "SEV3", reason: `Rule 3: ${severity} alert on a non-critical service. In-app notice, SEV3 suggested.` };
  if (severity === "info") return { rule: 4, action: "store", severity: null, reason: "Rule 4: info alert. Stored only." };
  return { rule: 5, action: "notice", severity: null, reason: "Rule 5: no other rule matched. In-app notice." };
}

/** SEV1 is worse than SEV2. */
export const isWorse = (a: IncidentSeverity | null, b: IncidentSeverity) => !!a && a < b;
