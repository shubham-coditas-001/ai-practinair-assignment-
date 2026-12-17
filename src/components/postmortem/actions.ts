"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { ROOT_CAUSE_CATEGORIES, SECTION_KEYS, SECTIONS } from "@/server/postmortem/sections";
import {
  addComment, publish, reopen, requestPostmortem, resolveComment, SectionConflictError, setNoAction, setRootCauseCategory, submitForReview, updateSection,
} from "@/server/postmortem/service";

function refresh() {
  revalidatePath("/incidents/[number]", "layout");
  revalidatePath("/postmortems");
}

const text = z.string().max(20_000, "Use at most 20,000 characters.");
const saveSchema = z.object({ postmortemId: id, section: z.enum(SECTION_KEYS), text, base: z.string().max(20_000) });
/** A conflict is a normal result: it carries the stored text, so the editor can show both. */
export async function saveSectionAction(input: z.input<typeof saveSchema>) {
  return runAction(saveSchema, input, async (ctx, data): Promise<{ conflictWith: string | null }> => {
    try {
      await updateSection(ctx, data);
    } catch (e) {
      if (e instanceof SectionConflictError) return { conflictWith: e.current };
      throw e;
    }
    refresh();
    return { conflictWith: null };
  });
}

const categorySchema = z.object({ postmortemId: id, category: z.enum(ROOT_CAUSE_CATEGORIES, "Choose a category.") });
export async function setCategoryAction(input: { postmortemId: string; category: string }) {
  return runAction(categorySchema, input, async (ctx, data) => {
    await setRootCauseCategory(ctx, data);
    refresh();
  });
}

const noActionSchema = z.object({ postmortemId: id, reason: z.string().trim().max(1000, "Use at most 1,000 characters.") });
export async function setNoActionAction(input: z.input<typeof noActionSchema>) {
  return runAction(noActionSchema, input, async (ctx, data) => {
    await setNoAction(ctx, data);
    refresh();
  });
}

const moveSchema = z.object({ postmortemId: id, to: z.enum(["in_review", "published", "draft"]) });
export async function moveAction(input: z.input<typeof moveSchema>) {
  return runAction(moveSchema, input, async (ctx, { postmortemId, to }) => {
    await { in_review: submitForReview, published: publish, draft: reopen }[to](ctx, postmortemId);
    refresh();
  });
}

const commentSchema = z.object({
  postmortemId: id,
  section: z.string().refine((s) => SECTIONS.some((x) => x.id === s), "Choose a section."),
  body: z.string().trim().min(1, "Write a comment.").max(4000, "Use at most 4,000 characters."),
});
export async function addCommentAction(input: z.input<typeof commentSchema>) {
  return runAction(commentSchema, input, async (ctx, data) => {
    await addComment(ctx, data);
    refresh();
  });
}

const resolveSchema = z.object({ commentId: id, resolved: z.boolean() });
export async function resolveCommentAction(input: z.input<typeof resolveSchema>) {
  return runAction(resolveSchema, input, async (ctx, data) => {
    await resolveComment(ctx, data);
    refresh();
  });
}

export async function requestPostmortemAction(input: { incidentId: string }) {
  return runAction(z.object({ incidentId: id }), input, async (ctx, data) => {
    await requestPostmortem(ctx, data.incidentId);
    refresh();
  });
}
