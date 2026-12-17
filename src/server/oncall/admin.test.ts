import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { ctxFor, makeUser, resetDb } from "@/test/helpers";
import { addOverride, fromLocal, policySchema, savePolicy, saveRotation } from "./admin";

vi.mock("@/server/incidents/service", () => ({ onAcknowledged: async () => {} }));
beforeEach(resetDb);

it("TC-3.3-1 and TC-3.3-2 policies keep their order, need a level and a timeout of 1 minute, and are admin-only", async () => {
  const [admin, a, b, viewer] = [await makeUser({ role: "ADMIN" }), await makeUser(), await makeUser(), await makeUser({ role: "VIEWER" })];
  const level = (targetId: string, timeoutMin = 5) => ({ targetType: "user" as const, targetId, timeoutMin });
  expect(policySchema.safeParse({ name: "P", levels: [] }).success).toBe(false);
  expect(policySchema.safeParse({ name: "P", levels: [level(a.id, 0)] }).success).toBe(false);
  await expect(savePolicy(ctxFor(a), { name: "P", levels: [level(a.id)] })).rejects.toMatchObject({ status: 403 });
  await expect(savePolicy(ctxFor(admin), { name: "P", levels: [level(viewer.id)] })).rejects.toMatchObject({ status: 422 });
  const id = await savePolicy(ctxFor(admin), { name: "P", levels: [level(a.id), level(b.id), level(admin.id)] });
  await savePolicy(ctxFor(admin), { id, name: "P", levels: [level(admin.id), level(a.id), level(b.id)] });
  expect((await prisma.escalationLevel.findMany({ where: { policyId: id }, orderBy: { level: "asc" } })).map((l) => l.userId)).toEqual([admin.id, a.id, b.id]);
  expect(await prisma.auditLog.count()).toBe(2);
});

it("TC-3.1-5 rotation times are local to the schedule; a backwards override is refused", async () => {
  expect(fromLocal("2026-07-01T09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
  const admin = ctxFor(await makeUser({ role: "ADMIN" }));
  const team = await prisma.team.create({ data: { name: "T" } });
  const scheduleId = await saveRotation(admin, { teamId: team.id, name: "S", timezone: "America/New_York", startAt: "2026-12-07T09:00", userIds: [admin.actor.id] });
  expect((await prisma.scheduleLayer.findFirstOrThrow()).startAt.toISOString()).toBe("2026-12-07T14:00:00.000Z");
  await expect(addOverride(admin, { scheduleId, userId: admin.actor.id, startsAt: "2030-01-02T09:00", endsAt: "2030-01-01T09:00" })).rejects.toMatchObject({ status: 422 });
});
