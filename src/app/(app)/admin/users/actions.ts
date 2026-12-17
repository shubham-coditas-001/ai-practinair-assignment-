"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/lib/action";
import { id } from "@/lib/schemas";
import { createUserInput, resetPasswordInput, setActiveInput, updateUserInput } from "@/server/auth/schemas";
import { createUser, getDeactivationImpact, resetPassword, setUserActive, updateUser, type DeactivationImpact } from "@/server/auth/users";

export async function createUserAction(input: unknown): Promise<ActionResult> {
  return runAction(createUserInput, input, async (ctx, data) => {
    await createUser(ctx, data);
    revalidatePath("/admin/users");
    return undefined;
  });
}

export async function updateUserAction(input: unknown): Promise<ActionResult> {
  return runAction(updateUserInput, input, async (ctx, data) => {
    await updateUser(ctx, data);
    revalidatePath("/admin/users");
    return undefined;
  });
}

export async function setUserActiveAction(input: unknown): Promise<ActionResult<DeactivationImpact | null>> {
  return runAction(setActiveInput, input, async (ctx, data) => {
    const impact = await setUserActive(ctx, data);
    revalidatePath("/admin/users");
    return impact;
  });
}

export async function resetPasswordAction(input: unknown): Promise<ActionResult> {
  return runAction(resetPasswordInput, input, async (ctx, data) => {
    await resetPassword(ctx, data);
    revalidatePath("/admin/users");
    return undefined;
  });
}

export async function deactivationImpactAction(input: unknown): Promise<ActionResult<DeactivationImpact>> {
  return runAction(z.object({ id }), input, (ctx, data) => getDeactivationImpact(ctx, data.id));
}
