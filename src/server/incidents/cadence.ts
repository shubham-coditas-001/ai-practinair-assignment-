import type { IncidentSeverity } from "@prisma/client";

/** Minutes between status updates. SEV3/4 have no cadence. */
export const CADENCE_MIN: Record<IncidentSeverity, number | null> = { SEV1: 30, SEV2: 60, SEV3: null, SEV4: null };
export function nextUpdateDue(severity: IncidentSeverity, from: Date): Date | null {
  const m = CADENCE_MIN[severity];
  return m ? new Date(from.getTime() + m * 60_000) : null;
}
