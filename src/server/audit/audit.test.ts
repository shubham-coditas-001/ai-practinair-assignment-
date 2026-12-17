import { beforeEach, expect, it } from "vitest";
import { inTx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { createUser, resetPassword, setUserActive, updateUser } from "@/server/auth/users";
import { ctxFor, makeService, makeUser, resetDb } from "@/test/helpers";
import { describeAction, listAuditActors, listAuditEntityTypes, listAuditLogs, PAGE_SIZE } from "./list";
import { recordAudit } from "./service";

beforeEach(resetDb);

const entry = { action: "service.update", entityType: "service", entityId: "1", entityName: "payments-api" };
const fields = { name: "Asha", email: "asha@x.com", role: "RESPONDER" as const, phone: null, timezone: "UTC", teamIds: [] };

it("TC-15.1-1 records actor, old value, new value and time, and says it in words", async () => {
  const at = new Date("2026-12-17T10:00:00Z");
  const ctx = ctxFor(await makeUser({ role: "ADMIN", name: "Asha" }), () => at);
  const service = await makeService({ key: "payments-api" });
  await recordAudit(ctx, { ...entry, entityId: service.id, before: { tier: "high", name: "a" }, after: { tier: "critical", name: "a" } });
  expect((await listAuditLogs(ctx)).rows).toMatchObject([
    { at, actor: "Asha", summary: "changed tier of", entityName: "payments-api", href: "/services/payments-api", changes: [{ field: "tier", before: "high", after: "critical" }] },
  ]);
  await prisma.service.update({ where: { id: service.id }, data: { archivedAt: at } });
  expect((await listAuditLogs(ctx)).rows[0]).toMatchObject({ entityName: "payments-api", href: null });
  expect(describeAction("user.password_set", "user", [])).toBe("set the password of");
});

it("TC-15.1-2 and TC-15.1-3 each user change writes one entry without secrets", async () => {
  const ctx = ctxFor(await makeUser({ role: "ADMIN" }));
  const u = await createUser(ctx, { ...fields, password: "correct-horse-battery" });
  await updateUser(ctx, { ...fields, id: u.id, name: "Asha R" });
  await updateUser(ctx, { ...fields, id: u.id, name: "Asha R", role: "VIEWER" });
  await setUserActive(ctx, { id: u.id, active: false });
  await setUserActive(ctx, { id: u.id, active: true });
  await resetPassword(ctx, { id: u.id, password: "another-long-password" });
  const rows = await prisma.auditLog.findMany();
  expect(rows.map((r) => r.action).sort()).toEqual(["user.activate", "user.create", "user.deactivate", "user.password_set", "user.role_change", "user.update"]);
  expect(JSON.stringify(rows)).not.toMatch(/\$2[aby]\$|correct-horse|another-long/);
});

it("TC-15.1-4 and TC-15.1-5 a failed change or an unchanged save leaves no entry", async () => {
  const ctx = ctxFor(await makeUser({ role: "ADMIN" }));
  await expect(inTx(ctx, async (c) => {
    await recordAudit(c, { ...entry, before: { a: 1 }, after: { a: 2 } });
    throw new Error("boom");
  })).rejects.toThrow("boom");
  await recordAudit(ctx, { ...entry, before: { a: [1], updatedAt: 1 }, after: { a: [1], updatedAt: 2 } });
  expect(await prisma.auditLog.count()).toBe(0);
});

it("TC-15.1-6 an entry cannot be changed or deleted, even by direct SQL", async () => {
  await recordAudit(ctxFor(await makeUser()), { ...entry, after: { a: 1 } });
  await expect(prisma.$executeRaw`UPDATE audit_logs SET action = 'x'`).rejects.toThrow(/append-only/);
  await expect(prisma.$executeRaw`DELETE FROM audit_logs`).rejects.toThrow(/append-only/);
});

it("TC-15.1-7 filters by person, entity and day in the viewer's timezone; others are refused", async () => {
  const asha = await makeUser({ role: "ADMIN", timezone: "Asia/Kolkata" });
  const ben = await makeUser({ role: "ADMIN" });
  // 19:00 UTC on the 16th is already the 17th in Kolkata.
  await recordAudit(ctxFor(asha, () => new Date("2026-12-16T19:00:00Z")), { ...entry, after: { a: 1 } });
  await recordAudit(ctxFor(ben, () => new Date("2026-12-16T12:00:00Z")), { ...entry, entityType: "team", entityId: "2", after: { a: 1 } });
  const ctx = ctxFor(asha);
  const count = async (f: Parameters<typeof listAuditLogs>[1]) => (await listAuditLogs(ctx, f)).rows.length;
  expect(await count({})).toBe(2);
  expect(await count({ actorId: ben.id })).toBe(1);
  expect(await count({ entityType: "service", entityId: "1" })).toBe(1);
  expect(await count({ from: "2026-12-17", to: "2026-12-17" })).toBe(1);
  expect(await count({ to: "2026-12-16" })).toBe(1);
  for (const role of ["RESPONDER", "VIEWER"] as const) {
    const other = ctxFor(await makeUser({ role }));
    for (const read of [listAuditLogs, listAuditActors, listAuditEntityTypes])
      await expect(read(other)).rejects.toMatchObject({ status: 403 });
  }
});

it("FR-15.1 pages through entries with equal times without gaps or repeats", async () => {
  const ctx = ctxFor(await makeUser({ role: "ADMIN" }));
  const at = new Date("2026-12-17T10:00:00Z");
  await prisma.auditLog.createMany({ data: Array.from({ length: PAGE_SIZE + 5 }, () => ({ ...entry, at })) });
  const first = await listAuditLogs(ctx);
  const second = await listAuditLogs(ctx, { cursor: first.nextCursor ?? undefined });
  expect([first.rows.length, second.rows.length, second.nextCursor]).toEqual([PAGE_SIZE, 5, null]);
  expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(PAGE_SIZE + 5);
});
