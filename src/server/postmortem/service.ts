import type { Ctx } from "@/lib/ctx";
import { notBuilt } from "@/lib/not-built";

/** Creates the postmortem for a resolved SEV1/2, in the resolve transaction. Safe to repeat: an existing one returns to draft. */
export async function createForIncident(_ctx: Ctx, _i: { incidentId: string; ownerId: string; required?: boolean }): Promise<string> {
  return notBuilt("createForIncident");
}
