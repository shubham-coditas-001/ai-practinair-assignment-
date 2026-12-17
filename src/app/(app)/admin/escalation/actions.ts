"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { deletePolicy, policySchema, savePolicy } from "@/server/oncall/admin";

export async function savePolicyAction(input: z.input<typeof policySchema>) {
  return runAction(policySchema, input, async (ctx, d) => {
    await savePolicy(ctx, d);
    revalidatePath("/admin/escalation");
  });
}
export async function deletePolicyAction(input: { id: string }) {
  return runAction(z.object({ id }), input, async (ctx, d) => {
    await deletePolicy(ctx, d.id);
    revalidatePath("/admin/escalation");
  });
}
