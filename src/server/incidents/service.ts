import type { DetectionSource, Incident, IncidentRoleType, IncidentSeverity, IncidentStatus } from "@prisma/client";
import type { Ctx } from "@/lib/ctx";
import { notBuilt } from "@/lib/not-built";

export type DeclareInput = {
  title: string;
  severity: IncidentSeverity;
  serviceIds: string[];
  description?: string;
  customerImpact?: string;
  startedAt?: Date;
  detectedAt?: Date;
  /** Links the alert; started/detected come from it. Returns the existing incident if the alert already has one. */
  alertId?: string;
  detectionSource?: DetectionSource;
  icId?: string;
};
/**
 * Declares an incident and writes its timeline. Sets nextUpdateDueAt. Pages the first service's policy for SEV1/2
 * (a system actor leaves IC empty; a user becomes IC), unless the alert's chain is already active or acked.
 */
export async function declareIncident(_ctx: Ctx, _input: DeclareInput): Promise<Incident> {
  return notBuilt("declareIncident");
}
/** Links an alert to an open incident: sets alert.incidentId/linkedAt, adds its service, writes the timeline. */
export async function linkAlert(_ctx: Ctx, _i: { incidentId: string; alertId: string }): Promise<void> {
  notBuilt("linkAlert");
}
/** Called by on-call when someone acks: sets acknowledgedAt if empty, adds them, makes them IC if SEV1/2 has none (D-02). */
export async function onAcknowledged(_ctx: Ctx, _i: { incidentId: string; userId: string }): Promise<void> {
  notBuilt("onAcknowledged");
}
/** Enforces transitions and permissions. Resolving needs a summary and cancels pages and creates the postmortem. */
export async function changeStatus(
  _ctx: Ctx,
  _i: { incidentId: string; to: IncidentStatus; reason?: string; summary?: string; version?: number; followUpTaskIds?: string[]; followUpDueAt?: Date },
): Promise<Incident> {
  return notBuilt("changeStatus");
}
export type IncidentAccess = { incident: Incident; icId: string | null; commsId: string | null; participantIds: string[] };
/** Loads an incident by id with the role facts that can() needs. Throws NotFoundError. */
export async function loadIncident(_ctx: Ctx, _id: string): Promise<IncidentAccess> {
  return notBuilt("loadIncident");
}
export type { IncidentRoleType };
