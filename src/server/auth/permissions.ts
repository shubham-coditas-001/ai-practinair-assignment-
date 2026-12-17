import type { Actor } from "@/lib/ctx";
import { ForbiddenError } from "@/lib/errors";

/** The permission matrix in docs/modules/01-auth-users/spec.md. */
export type Action =
  | "view"
  | "report_issue"
  | "subscribe"
  | "respond" // ack, declare, tasks, notes, decisions, add responders
  | "incident.command" // severity, status, roles, resolve
  | "incident.revert" // reopen or move backward
  | "update.publish"
  | "postmortem.edit"
  | "postmortem.publish"
  | "admin";

/** Facts about the resource, loaded by the caller. */
export type Resource = {
  icId?: string | null;
  commsId?: string | null;
  ownerId?: string | null;
  participantIds?: string[];
};

export function can(actor: Pick<Actor, "id" | "role"> | null, action: Action, r: Resource = {}): boolean {
  if (!actor) return false;
  if (actor.role === "ADMIN") return true;
  if (action === "view" || action === "report_issue" || action === "subscribe") return true;
  if (actor.role === "VIEWER") return false;
  switch (action) {
    case "respond":
      return true;
    case "incident.command":
      return !r.icId || r.icId === actor.id;
    case "incident.revert":
      return r.icId === actor.id;
    case "update.publish":
      return r.icId === actor.id || r.commsId === actor.id;
    case "postmortem.edit":
      return r.ownerId === actor.id || !!r.participantIds?.includes(actor.id);
    case "postmortem.publish":
      return r.ownerId === actor.id;
    default:
      return false;
  }
}

/** A null actor is the system (jobs, webhooks) and is always allowed. */
export function assertCan(actor: Actor | null, action: Action, r: Resource = {}) {
  if (actor && !can(actor, action, r)) throw new ForbiddenError();
}
