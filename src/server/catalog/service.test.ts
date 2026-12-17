import type { User } from "@prisma/client";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { ctxFor, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { createServiceSchema, suggestKey, updateServiceSchema } from "./schemas";
import { archiveService, createService, createTeam, deleteTeam, getRelatedServiceIds, getServiceByKey, healthFrom, listServiceOptions, setDependencies, setMembers, updateService, updateTeam } from "./service";

describe("catalog rules", () => {
  it("TC-2.2-5 health comes from the worst open severity", () => {
    expect(healthFrom(["SEV3", "SEV1"])).toBe("outage");
    expect(healthFrom(["SEV2"])).toBe("degraded");
    expect(healthFrom(["SEV3"])).toBe("degraded");
    expect(healthFrom(["SEV4"])).toBe("operational");
    expect(healthFrom([])).toBe("operational");
  });
  it("suggests a valid key from the name", () => {
    expect(suggestKey("  Café & Payments API ")).toBe("cafe-payments-api");
  });
});

describe("catalog", () => {
  let admin: User;
  beforeEach(async () => {
    await resetDb();
    admin = await makeUser({ role: "ADMIN" });
  });
  const valid = async (o: Record<string, unknown> = {}) => {
    const s = await makeService();
    return { key: "payments-api", name: "Payments API", tier: "critical", teamId: s.teamId, escalationPolicyId: s.escalationPolicyId, ...o };
  };

  it("TC-2.1-1 a team is created with members, and they can be replaced", async () => {
    const [a, b, c] = [await makeUser(), await makeUser(), await makeUser()];
    const team = await createTeam(ctxFor(admin), { name: "Payments", memberIds: [a.id, b.id, a.id] });
    expect(await prisma.teamMember.count({ where: { teamId: team.id } })).toBe(2);
    await setMembers(ctxFor(admin), { id: team.id, memberIds: [c.id] });
    expect((await prisma.teamMember.findMany({ where: { teamId: team.id } })).map((m) => m.userId)).toEqual([c.id]);
    await expect(createTeam(ctxFor(admin), { name: "Payments", memberIds: [] })).rejects.toMatchObject({ fields: { name: expect.any(String) } });
    await updateTeam(ctxFor(admin), { id: team.id, name: "Money", memberIds: [a.id] });
    expect(await prisma.auditLog.count({ where: { entityId: team.id } })).toBe(3);
  });

  it("TC-2.1-2 a team that owns a service is not deleted, and the service is named", async () => {
    const s = await makeService({ name: "Payments API" });
    await expect(deleteTeam(ctxFor(admin), s.teamId)).rejects.toThrow(/Payments API/);
    const empty = await createTeam(ctxFor(admin), { name: "Empty", memberIds: [admin.id] });
    await deleteTeam(ctxFor(admin), empty.id);
    expect(await prisma.team.findUnique({ where: { id: empty.id } })).toBeNull();
  });

  it("TC-2.2-2 rejects a duplicate key, an invalid key and an unsafe runbook link", async () => {
    const d = await valid();
    await createService(ctxFor(admin), createServiceSchema.parse(d));
    await expect(createService(ctxFor(admin), createServiceSchema.parse(d))).rejects.toMatchObject({ fields: { key: expect.any(String) } });
    for (const bad of [{ key: "Payments API" }, { key: "-x" }, { runbookUrl: "javascript:alert(1)" }])
      expect(createServiceSchema.safeParse({ ...d, ...bad }).error?.issues[0].path[0]).toBe(Object.keys(bad)[0]);
  });

  it("TC-2.2-3 refuses to change the key", async () => {
    const s = await makeService({ key: "old-key" });
    const d = updateServiceSchema.parse({ ...(await valid()), id: s.id, key: "new-key" });
    await expect(updateService(ctxFor(admin), d)).rejects.toMatchObject({ fields: { key: expect.any(String) } });
    await updateService(ctxFor(admin), { ...d, key: "old-key", name: "Renamed" });
    expect(await prisma.service.findUnique({ where: { id: s.id } })).toMatchObject({ key: "old-key", name: "Renamed" });
  });

  it("TC-2.2-4 an archived service keeps its incidents and leaves the pickers", async () => {
    const s = await makeService({ key: "gone" });
    const i = await makeIncident({ serviceIds: [s.id] });
    await expect(archiveService(ctxFor(admin), { id: s.id })).rejects.toThrow(/INC-/);
    await prisma.incident.update({ where: { id: i.id }, data: { status: "resolved" } });
    await archiveService(ctxFor(admin), { id: s.id });
    expect(await getServiceByKey(ctxFor(admin), "gone")).toBeNull();
    expect(await listServiceOptions(ctxFor(admin))).toEqual([]);
    expect(await prisma.incidentService.count({ where: { serviceId: s.id } })).toBe(1);
  });

  it("TC-2.3-1 and TC-2.3-3 related services go one hop in both directions", async () => {
    const [a, b, c] = [await makeService(), await makeService(), await makeService()];
    await setDependencies(ctxFor(admin), { id: a.id, dependsOnIds: [b.id, b.id] });
    await setDependencies(ctxFor(admin), { id: b.id, dependsOnIds: [c.id] });
    expect(await getRelatedServiceIds(ctxFor(admin), a.id)).toEqual([b.id]);
    expect((await getRelatedServiceIds(ctxFor(admin), b.id)).sort()).toEqual([a.id, c.id].sort());
  });

  it("TC-2.3-2 refuses a self-dependency and allows a cycle", async () => {
    const [a, b] = [await makeService(), await makeService()];
    await expect(setDependencies(ctxFor(admin), { id: a.id, dependsOnIds: [a.id] })).rejects.toThrow(/itself/);
    await setDependencies(ctxFor(admin), { id: a.id, dependsOnIds: [b.id] });
    await setDependencies(ctxFor(admin), { id: b.id, dependsOnIds: [a.id] });
    expect(await getRelatedServiceIds(ctxFor(admin), a.id)).toEqual([b.id]);
  });

  it("TC-2.4-1 a service needs an escalation policy that exists", async () => {
    const d = await valid();
    expect(createServiceSchema.safeParse({ ...d, escalationPolicyId: "" }).error?.issues[0].path).toEqual(["escalationPolicyId"]);
    const missing = createServiceSchema.parse({ ...d, escalationPolicyId: "11111111-1111-4111-8111-111111111111" });
    await expect(createService(ctxFor(admin), missing)).rejects.toMatchObject({ fields: { escalationPolicyId: expect.any(String) } });
    expect(await prisma.service.findUnique({ where: { key: "payments-api" } })).toBeNull();
  });

  it("only Admins change the catalog", async () => {
    const s = await makeService();
    for (const role of ["RESPONDER", "VIEWER"] as const) {
      const c = ctxFor(await makeUser({ role }));
      await expect(createTeam(c, { name: "X", memberIds: [] })).rejects.toThrow(ForbiddenError);
      await expect(deleteTeam(c, s.teamId)).rejects.toThrow(ForbiddenError);
      await expect(archiveService(c, { id: s.id })).rejects.toThrow(ForbiddenError);
      await expect(setDependencies(c, { id: s.id, dependsOnIds: [] })).rejects.toThrow(ForbiddenError);
    }
  });
});
