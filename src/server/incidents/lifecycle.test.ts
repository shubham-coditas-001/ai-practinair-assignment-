import { beforeEach, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { systemCtx } from "@/lib/ctx";
import { ackPage } from "@/server/oncall/service";
import { exportMarkdown, listEvents } from "@/server/timeline/service";
import { ctxFor, fakeClock, makeService, makeUser, resetDb } from "@/test/helpers";
import { changeStatus, declareIncident } from "./service";

beforeEach(resetDb);

it("TC-10.1-1 alert, page, ack, resolve and reopen with the real modules give the expected history", async () => {
  const asha = await makeUser({ name: "Asha" });
  const service = await makeService({ name: "Payments", levelUserIds: [asha.id] });
  const clock = fakeClock();
  const at = clock.now();
  const alert = await prisma.alert.create({
    data: { serviceId: service.id, source: "datadog", fingerprint: "f", title: "5xx", severity: "critical", occurredAt: at, receivedAt: at, lastSeenAt: at, rawPayload: {} },
  });
  clock.addMinutes(7);
  const inc = await declareIncident(systemCtx(clock.now), { title: "Payments down", severity: "SEV1", serviceIds: [service.id], alertId: alert.id });
  clock.addMinutes(1);
  const page = await prisma.page.findFirstOrThrow({ where: { incidentId: inc.id } });
  const ctx = ctxFor(asha, clock.now);
  await ackPage(ctx, { pageId: page.id, byUserId: asha.id });
  clock.addMinutes(10);
  await changeStatus(ctx, { incidentId: inc.id, to: "resolved", summary: "Rolled back" });
  clock.addMinutes(5);
  await changeStatus(ctx, { incidentId: inc.id, to: "investigating", reason: "Errors are back" });
  clock.addMinutes(5);
  await changeStatus(ctx, { incidentId: inc.id, to: "resolved", summary: "Fixed properly" });

  expect((await listEvents(ctx, inc.id)).map((e) => e.type)).toEqual([
    "alert.linked", "incident.declared", "page.sent", "page.acknowledged", "role.assigned", "incident.resolved", "incident.reopened", "incident.resolved",
  ]);
  expect(await prisma.postmortem.count({ where: { incidentId: inc.id } })).toBe(1);
  expect((await exportMarkdown(ctx, inc.id)).markdown).toContain("Asha became Incident Commander");
});
