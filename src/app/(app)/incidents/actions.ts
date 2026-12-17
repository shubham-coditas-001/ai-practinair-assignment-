"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/lib/action";
import { id } from "@/lib/schemas";
import { getDeclareOptions } from "@/server/incidents/queries";
import * as incidents from "@/server/incidents/service";

const severity = z.enum(["SEV1", "SEV2", "SEV3", "SEV4"]);
const when = z.coerce.date().optional();
const refresh = () => revalidatePath("/", "layout");

const declareSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(200, "Use at most 200 characters."),
  severity,
  serviceIds: z.array(id).min(1, "Choose at least one service."),
  customerImpact: z.string().max(5000).optional(),
  startedAt: when,
  icId: id.optional(),
  alertId: id.optional(),
});
export async function declareIncident(input: z.input<typeof declareSchema>) {
  return runAction(declareSchema, input, async (ctx, data) => {
    const incident = await incidents.declareIncident(ctx, data);
    refresh();
    return { number: incident.number };
  });
}

export async function loadDeclareOptions() {
  return runAction(z.undefined(), undefined, (ctx) => getDeclareOptions(ctx));
}

const base = z.object({ incidentId: id });
const versioned = base.extend({ version: z.number().int() });
const done = async (p: Promise<unknown>) => {
  await p;
  refresh();
  return undefined;
};

const statusSchema = versioned.extend({
  to: z.enum(["investigating", "identified", "monitoring", "resolved"]),
  reason: z.string().max(2000).optional(),
  summary: z.string().max(5000).optional(),
  followUpTaskIds: z.array(id).optional(),
});
export async function changeStatus(input: z.input<typeof statusSchema>) {
  return runAction(statusSchema, input, (ctx, data) => done(incidents.changeStatus(ctx, data)));
}

const severitySchema = versioned.extend({ to: severity, reason: z.string().max(2000) });
export async function changeSeverity(input: z.input<typeof severitySchema>) {
  return runAction(severitySchema, input, (ctx, data) => done(incidents.changeSeverity(ctx, data)));
}

const mitigatedSchema = versioned.extend({ mitigated: z.boolean() });
export async function setMitigated(input: z.input<typeof mitigatedSchema>) {
  return runAction(mitigatedSchema, input, (ctx, data) => done(incidents.setMitigated(ctx, data)));
}

const roleSchema = base.extend({ role: z.enum(["IC", "COMMS", "SCRIBE"]), userId: id.nullable() });
export async function assignRole(input: z.input<typeof roleSchema>) {
  return runAction(roleSchema, input, (ctx, data) => done(incidents.assignRole(ctx, data)));
}

const respondersSchema = base.extend({ userIds: z.array(id), teamIds: z.array(id) });
export async function addResponders(input: z.input<typeof respondersSchema>) {
  return runAction(respondersSchema, input, async (ctx, data) => {
    const result = await incidents.addResponders(ctx, data);
    refresh();
    return result;
  });
}

const removeSchema = base.extend({ userId: id });
export async function removeResponder(input: z.input<typeof removeSchema>) {
  return runAction(removeSchema, input, (ctx, data) => done(incidents.removeResponder(ctx, data)));
}

const updateSchema = versioned.extend({
  title: z.string().trim().min(1, "Enter a title.").max(200, "Use at most 200 characters.").optional(),
  description: z.string().max(10_000).optional(),
  customerImpact: z.string().max(5000).optional(),
  startedAt: when,
  warRoomUrl: z.string().max(2000).optional(),
});
export async function updateIncident(input: z.input<typeof updateSchema>) {
  return runAction(updateSchema, input, (ctx, data) => done(incidents.updateIncident(ctx, data)));
}
