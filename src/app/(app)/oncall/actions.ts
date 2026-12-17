"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { addOverride, overrideSchema, removeOverride, rotationSchema, saveRotation } from "@/server/oncall/admin";

export async function saveRotationAction(input: z.input<typeof rotationSchema>) {
  return runAction(rotationSchema, input, async (ctx, d) => {
    await saveRotation(ctx, d);
    revalidatePath("/oncall", "layout");
  });
}
export async function addOverrideAction(input: z.input<typeof overrideSchema>) {
  return runAction(overrideSchema, input, async (ctx, d) => {
    await addOverride(ctx, d);
    revalidatePath("/oncall", "layout");
  });
}
export async function removeOverrideAction(input: { id: string }) {
  return runAction(z.object({ id }), input, async (ctx, d) => {
    await removeOverride(ctx, d.id);
    revalidatePath("/oncall", "layout");
  });
}
