"use server";

import { TaskStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { httpUrl, id } from "@/lib/schemas";
import { createTask, deleteTask, logDecision, setTaskStatus, updateTask } from "@/server/tasks/service";

const title = z.string().trim().min(1, "Enter a title.").max(300, "Use at most 300 characters.");
const dueAt = z.iso.datetime({ message: "Pick a date." }).transform((s) => new Date(s));
const link = z.union([z.literal(""), httpUrl], { error: "Enter a link starting with http:// or https://." });

const createSchema = z.object({ incidentId: id, title, ownerId: id.optional(), dueAt: dueAt.optional(), isFollowUp: z.boolean().default(false), externalUrl: link.optional() });
const updateSchema = z.object({ taskId: id, title: title.optional(), ownerId: id.optional(), dueAt: dueAt.nullable().optional(), externalUrl: link.optional() });
const statusSchema = z.object({ taskId: id, status: z.enum(TaskStatus) });
const decisionSchema = z.object({
  incidentId: id,
  decision: z.string().trim().min(1, "Enter the decision.").max(1000),
  rationale: z.string().trim().min(1, "Enter the reason.").max(4000),
  supersedesId: id.optional(),
});
/** Tasks show on the incident, postmortem, home and My tasks pages. */
const refresh = () => revalidatePath("/", "layout");

export async function createTaskAction(input: z.input<typeof createSchema>) {
  return runAction(createSchema, input, async (ctx, d) => {
    await createTask(ctx, d);
    refresh();
  });
}
export async function updateTaskAction(input: z.input<typeof updateSchema>) {
  return runAction(updateSchema, input, async (ctx, d) => {
    await updateTask(ctx, d);
    refresh();
  });
}
export async function setTaskStatusAction(input: z.input<typeof statusSchema>) {
  return runAction(statusSchema, input, async (ctx, d) => {
    await setTaskStatus(ctx, d);
    refresh();
  });
}
export async function deleteTaskAction(input: { taskId: string }) {
  return runAction(z.object({ taskId: id }), input, async (ctx, d) => {
    await deleteTask(ctx, d);
    refresh();
  });
}
export async function logDecisionAction(input: z.input<typeof decisionSchema>) {
  return runAction(decisionSchema, input, async (ctx, d) => {
    await logDecision(ctx, d);
    refresh();
  });
}
