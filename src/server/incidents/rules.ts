import type { IncidentRoleType, IncidentSeverity, IncidentStatus } from "@prisma/client";

/** Pure rules, safe to import in client components. */
export const SEVERITIES: IncidentSeverity[] = ["SEV1", "SEV2", "SEV3", "SEV4"];
export const STATUSES: IncidentStatus[] = ["investigating", "identified", "monitoring", "resolved"];

export const SEVERITY_MEANING: Record<IncidentSeverity, string> = {
  SEV1: "Critical customer-facing outage",
  SEV2: "Major degradation, or an internal critical outage",
  SEV3: "Minor impact, workaround exists",
  SEV4: "Cosmetic or low risk",
};
export const ROLE_LABEL: Record<IncidentRoleType, string> = {
  IC: "Incident Commander", COMMS: "Comms Lead", SCRIBE: "Scribe", RESPONDER: "Responder",
};

export const TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  investigating: ["identified", "monitoring", "resolved"],
  identified: ["monitoring", "resolved", "investigating"],
  monitoring: ["resolved", "investigating", "identified"],
  resolved: ["investigating"],
};
export const isBackward = (from: IncidentStatus, to: IncidentStatus) => STATUSES.indexOf(to) < STATUSES.indexOf(from);
/** SEV1 and SEV2 page, need an IC and get a postmortem. */
export const isMajor = (s: IncidentSeverity) => s === "SEV1" || s === "SEV2";
