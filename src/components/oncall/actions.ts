"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { ackPage, escalatePage } from "@/server/oncall/service";

const schema = z.object({ pageId: id });

export async function ackPageAction(input: { pageId: string }) {
  return runAction(schema, input, async (ctx, d) => {
    const page = await ackPage(ctx, { ...d, byUserId: ctx.actor.id });
    revalidatePath("/", "layout");
    return { status: page.status, mine: page.ackedById === ctx.actor.id };
  });
}

export async function escalatePageAction(input: { pageId: string }) {
  return runAction(schema, input, async (ctx, d) => {
    await escalatePage(ctx, { ...d, reason: "manual" });
    revalidatePath("/", "layout");
  });
}
