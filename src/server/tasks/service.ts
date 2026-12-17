import type { Ctx } from "@/lib/ctx";
import { notBuilt } from "@/lib/not-built";

/** Turns open tasks into follow-ups with a due date. Called while resolving. */
export async function convertToFollowUps(_ctx: Ctx, _i: { incidentId: string; taskIds: string[]; dueAt: Date }): Promise<void> {
  notBuilt("convertToFollowUps");
}
