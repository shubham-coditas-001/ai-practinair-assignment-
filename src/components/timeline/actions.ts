"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import * as timeline from "@/server/timeline/service";

const refresh = () => revalidatePath("/", "layout");
const text = z.string().trim().min(1, "Write something first.").max(10_000, "Use at most 10,000 characters.");

const addSchema = z.object({ incidentId: id, text, occurredAt: z.coerce.date().optional() });
export async function addNote(input: z.input<typeof addSchema>) {
  return runAction(addSchema, input, async (ctx, data) => {
    await timeline.addNote(ctx, data);
    refresh();
  });
}

const editSchema = z.object({ eventId: id, text });
export async function editNote(input: z.input<typeof editSchema>) {
  return runAction(editSchema, input, async (ctx, data) => {
    await timeline.editNote(ctx, data);
    refresh();
  });
}

const highlightSchema = z.object({ eventId: id, highlighted: z.boolean() });
export async function setHighlighted(input: z.input<typeof highlightSchema>) {
  return runAction(highlightSchema, input, async (ctx, data) => {
    await timeline.setHighlighted(ctx, data);
    refresh();
  });
}

const exportSchema = z.object({ incidentId: id });
export async function exportTimeline(input: z.input<typeof exportSchema>) {
  return runAction(exportSchema, input, (ctx, data) => timeline.exportMarkdown(ctx, data.incidentId));
}
