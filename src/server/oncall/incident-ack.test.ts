import { beforeEach, expect, it } from "vitest";
import { systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { changeStatus, declareIncident } from "@/server/incidents/service";
import { ctxFor, makeService, makeUser, resetDb } from "@/test/helpers";
import { escalate } from "./jobs";
import { ackPage } from "./service";

beforeEach(resetDb);

it("TC-3.4-9 with the real incident module, ack racing the timeout makes the responder IC; a status change does not break escalation", async () => {
  for (let round = 0; round < 4; round++) {
    await resetDb();
    const [a, b, admin] = [await makeUser(), await makeUser(), await makeUser({ role: "ADMIN" })];
    const service = await makeService({ levelUserIds: [a.id, b.id] });
    const incident = await declareIncident(systemCtx(), { title: "Down", severity: "SEV1", serviceIds: [service.id] });
    const page = await prisma.page.findFirstOrThrow({ where: { incidentId: incident.id } });
    const late = () => new Date(Date.now() + 6 * 60_000);
    await Promise.all([ackPage(systemCtx(), { pageId: page.id, byUserId: a.id }), escalate({ pageId: page.id }, late)]);
    expect(await prisma.page.count({ where: { status: "sent" } })).toBe(0);
    expect(await prisma.incidentRole.findFirst({ where: { role: "IC" } })).toMatchObject({ userId: a.id });
    expect((await prisma.incident.findUniqueOrThrow({ where: { id: incident.id } })).acknowledgedAt).not.toBeNull();
    const second = await declareIncident(systemCtx(), { title: "Slow", severity: "SEV2", serviceIds: [service.id] });
    const p2 = await prisma.page.findFirstOrThrow({ where: { incidentId: second.id } });
    await Promise.allSettled([escalate({ pageId: p2.id }, late), changeStatus(ctxFor(admin), { incidentId: second.id, to: "identified" })]);
    expect(await prisma.page.count({ where: { incidentId: second.id, status: "sent" } })).toBe(1);
  }
});
