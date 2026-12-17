"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/lib/action";
import { id } from "@/lib/schemas";
import { publishUpdate, subscribe, unsubscribe } from "@/server/comms/service";

const publishSchema = z.object({
  incidentId: id,
  audience: z.enum(["internal", "stakeholders", "public"]),
  body: z.string().trim().min(1, "Write an update first."),
  changeStatusTo: z.enum(["investigating", "identified", "monitoring"]).optional(),
  aiGenerated: z.boolean(),
});

export async function publishUpdateAction(input: z.input<typeof publishSchema>): Promise<ActionResult<{ id: string }>> {
  return runAction(publishSchema, input, async (ctx, data) => {
    const update = await publishUpdate(ctx, data);
    revalidatePath("/incidents", "layout");
    return { id: update.id };
  });
}

const subscriptionSchema = z.object({ kind: z.enum(["incident", "service"]), id, on: z.boolean() });

export async function setSubscriptionAction(input: z.input<typeof subscriptionSchema>): Promise<ActionResult<{ on: boolean }>> {
  return runAction(subscriptionSchema, input, async (ctx, d) => {
    const target = d.kind === "incident" ? { incidentId: d.id } : { serviceId: d.id };
    await (d.on ? subscribe(ctx, target) : unsubscribe(ctx, target));
    revalidatePath(d.kind === "incident" ? "/incidents" : "/services", "layout");
    return { on: d.on };
  });
}
