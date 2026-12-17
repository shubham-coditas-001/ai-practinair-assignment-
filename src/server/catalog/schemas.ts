import { z } from "zod";
import { httpUrl, id } from "@/lib/schemas";

export const TIERS = ["critical", "high", "low"] as const;
export const HEALTHS = ["operational", "degraded", "outage"] as const;

const name = z.string().trim().min(1, "Enter a name.").max(80, "Use 80 characters or fewer.");
const optionalUrl = z.union([z.literal("").transform(() => null), httpUrl]).nullable().optional();

export const serviceKey = z
  .string()
  .min(1, "Enter a key.")
  .max(60, "Use 60 characters or fewer.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, digits and single hyphens.");

const fields = {
  name,
  description: z.string().trim().max(2000).default(""),
  teamId: z.uuid("Choose the team that owns this service."),
  tier: z.enum(TIERS),
  customerFacing: z.boolean().default(false),
  runbookUrl: optionalUrl,
  healthUrl: optionalUrl,
  escalationPolicyId: z.uuid("Choose an escalation policy, so alerts reach someone."),
  dependsOnIds: z.array(id).max(50).default([]),
};
export const createServiceSchema = z.object({ key: serviceKey, ...fields });
/** key is accepted only to refuse a change with a clear message. */
export const updateServiceSchema = z.object({ id, key: z.string().optional(), ...fields });
export const setDependenciesSchema = z.object({ id, dependsOnIds: fields.dependsOnIds });
export const serviceIdSchema = z.object({ id, archived: z.boolean().default(true) });

export const teamSchema = z.object({ name, memberIds: z.array(id).max(200).default([]) });
export const updateTeamSchema = teamSchema.extend({ id });
export const teamIdSchema = z.object({ id });

export type ServiceInput = z.input<typeof createServiceSchema>;
export type TeamInput = z.input<typeof teamSchema>;

/** "Payments API" -> "payments-api" */
export const suggestKey = (v: string) =>
  v.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-$/, "");
