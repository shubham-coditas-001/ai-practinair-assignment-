"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { createServiceSchema, serviceIdSchema, teamIdSchema, teamSchema, updateServiceSchema, updateTeamSchema } from "@/server/catalog/schemas";
import * as catalog from "@/server/catalog/service";

const refresh = () => {
  revalidatePath("/services", "layout");
  revalidatePath("/teams", "layout");
};

export async function createServiceAction(input: unknown) {
  return runAction(createServiceSchema, input, async (ctx, d) => {
    const { key } = await catalog.createService(ctx, d);
    refresh();
    return { key };
  });
}
export async function updateServiceAction(input: unknown) {
  return runAction(updateServiceSchema, input, async (ctx, d) => {
    const { key } = await catalog.updateService(ctx, d);
    refresh();
    return { key };
  });
}
export async function archiveServiceAction(input: unknown) {
  return runAction(serviceIdSchema, input, async (ctx, d) => {
    await catalog.archiveService(ctx, d);
    refresh();
  });
}
export async function createTeamAction(input: unknown) {
  return runAction(teamSchema, input, async (ctx, d) => {
    const { id } = await catalog.createTeam(ctx, d);
    refresh();
    return { id };
  });
}
export async function updateTeamAction(input: unknown) {
  return runAction(updateTeamSchema, input, async (ctx, d) => {
    const { id } = await catalog.updateTeam(ctx, d);
    refresh();
    return { id };
  });
}
export async function deleteTeamAction(input: unknown) {
  return runAction(teamIdSchema, input, async (ctx, d) => {
    await catalog.deleteTeam(ctx, d.id);
    refresh();
  });
}
