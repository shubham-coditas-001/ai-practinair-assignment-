"use server";

import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { markRead } from "@/server/notifications/service";

/** Marks one notification as read, or all when no id is given. */
export async function markReadAction(input: { id?: string }) {
  return runAction(z.object({ id: id.optional() }), input, (ctx, d) => markRead(ctx, d.id));
}
