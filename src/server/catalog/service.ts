import type { Ctx } from "@/lib/ctx";

export type Health = "operational" | "degraded" | "outage";

/** Active service by key, or null. */
export function getServiceByKey(ctx: Ctx, key: string) {
  return ctx.db.service.findFirst({ where: { key, archivedAt: null } });
}

/** Services one hop away in either direction (D-06). */
export async function getRelatedServiceIds(ctx: Ctx, serviceId: string): Promise<string[]> {
  const rows = await ctx.db.serviceDependency.findMany({ where: { OR: [{ serviceId }, { dependsOnId: serviceId }] } });
  return [...new Set(rows.map((r) => (r.serviceId === serviceId ? r.dependsOnId : r.serviceId)))];
}

/** Open SEV1 = outage, SEV2/3 = degraded, otherwise operational. */
export function healthFrom(openSeverities: string[]): Health {
  if (openSeverities.includes("SEV1")) return "outage";
  return openSeverities.some((s) => s === "SEV2" || s === "SEV3") ? "degraded" : "operational";
}

export async function getServiceHealth(ctx: Ctx, serviceIds: string[]): Promise<Map<string, Health>> {
  const rows = await ctx.db.incidentService.findMany({
    where: { serviceId: { in: serviceIds }, incident: { status: { not: "resolved" }, deletedAt: null } },
    select: { serviceId: true, incident: { select: { severity: true } } },
  });
  return new Map(serviceIds.map((id) => [id, healthFrom(rows.filter((r) => r.serviceId === id).map((r) => r.incident.severity))]));
}
