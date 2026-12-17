"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { createIntegration, INTEGRATION_TYPES, revokeIntegration } from "@/server/alerts/integrations";
import { acknowledgeAlert, reportIssue } from "@/server/alerts/service";

const reportSchema = z.object({
  title: z.string().trim().min(1, "Say what is wrong.").max(300, "Use 300 characters or fewer."),
  serviceId: z.uuid("Choose a service."),
  severity: z.enum(["critical", "high", "warning"], "Choose how bad it is."),
  description: z.string().trim().max(5000, "Use 5000 characters or fewer."),
});
export async function reportIssueAction(input: unknown) {
  return runAction(reportSchema, input, async (ctx, data) => {
    const r = await reportIssue(ctx, data);
    revalidatePath("/", "layout");
    return { alertId: r.alertId, deduplicated: r.deduplicated };
  });
}

export async function acknowledgeAlertAction(input: unknown) {
  return runAction(z.object({ alertId: id }), input, async (ctx, { alertId }) => {
    await acknowledgeAlert(ctx, alertId);
    revalidatePath("/", "layout");
  });
}

const integrationSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Use 100 characters or fewer."),
  type: z.enum(INTEGRATION_TYPES, "Choose a type."),
  serviceId: z.uuid().optional(),
});
export async function createIntegrationAction(input: unknown) {
  return runAction(integrationSchema, input, async (ctx, data) => {
    const r = await createIntegration(ctx, data);
    revalidatePath("/admin/integrations");
    return { apiKey: r.apiKey };
  });
}

export async function revokeIntegrationAction(input: unknown) {
  return runAction(z.object({ id }), input, async (ctx, data) => {
    await revokeIntegration(ctx, data.id);
    revalidatePath("/admin/integrations");
  });
}
