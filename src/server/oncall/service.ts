import type { Page } from "@prisma/client";
import type { Ctx } from "@/lib/ctx";
import { notBuilt } from "@/lib/not-built";

export type OnCall = { user: { id: string; name: string; phone: string | null }; until: Date };
/** Who is on call for a team's schedule. Null when nobody is. */
export async function getOnCall(_ctx: Ctx, _teamId: string, _at: Date): Promise<OnCall | null> {
  return notBuilt("getOnCall");
}
/** Starts a chain at level 1. Does nothing if a chain for this alert or incident is already active. */
export async function startPaging(_ctx: Ctx, _i: { alertId?: string; incidentId?: string; policyId: string }): Promise<void> {
  notBuilt("startPaging");
}
/** Pages one team's on-call user for an incident, outside the main chain. Returns the user id, or null when nobody is on call. */
export async function pageTeam(_ctx: Ctx, _i: { incidentId: string; teamId: string }): Promise<string | null> {
  return notBuilt("pageTeam");
}
/** Idempotent. Acks the chain and its alert, then calls incidents.onAcknowledged. byUserId supports email links. */
export async function ackPage(_ctx: Ctx, _i: { pageId: string; byUserId: string }): Promise<Page> {
  return notBuilt("ackPage");
}
/** Acknowledges an alert without needing a page id; acks its active chain if there is one. */
export async function ackAlert(_ctx: Ctx, _i: { alertId: string; byUserId: string }): Promise<void> {
  notBuilt("ackAlert");
}
export async function escalatePage(_ctx: Ctx, _i: { pageId: string; reason: "timeout" | "manual" }): Promise<void> {
  notBuilt("escalatePage");
}
/** Cancels unanswered pages when the alert or incident resolves. */
export async function cancelPages(_ctx: Ctx, _i: { alertId?: string; incidentId?: string }): Promise<void> {
  notBuilt("cancelPages");
}
