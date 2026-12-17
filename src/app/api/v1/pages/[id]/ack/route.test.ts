import { beforeEach, expect, it, vi } from "vitest";
import { systemCtx } from "@/lib/ctx";
import { prisma } from "@/lib/db";
import { createAckToken } from "@/server/notifications/ack-token";
import { getPageView, startPaging } from "@/server/oncall/service";
import { makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import * as route from "./route";

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock("@/server/auth/session", () => session);
vi.mock("@/server/incidents/service", () => ({ onAcknowledged: async () => {} }));
beforeEach(resetDb);

const call = (id: string, token?: string) =>
  route.POST(new Request("http://x", { method: "POST", body: JSON.stringify({ token }) }), { params: Promise.resolve({ id }) });

it("TC-5.4-1..4 the email token acks without a session; reading changes nothing; bad tokens are refused", async () => {
  const { UnauthorizedError } = await import("@/lib/errors");
  session.requireUser.mockRejectedValue(new UnauthorizedError());
  const user = await makeUser({ name: "Priya" });
  const service = await makeService({ levelUserIds: [user.id] });
  const start = async () => {
    const i = await makeIncident();
    await startPaging(systemCtx(), { incidentId: i.id, policyId: service.escalationPolicyId });
    return prisma.page.findFirstOrThrow({ where: { incidentId: i.id } });
  };
  const [page, other] = [await start(), await start()];
  expect((await getPageView(systemCtx(), page.id))?.state).toBe("open");
  expect("GET" in route).toBe(false);
  expect((await call(page.id)).status).toBe(401);
  expect((await call(page.id, createAckToken(other.id, new Date()))).status).toBe(401);
  expect((await call(page.id, createAckToken(page.id, new Date(Date.now() - 90_000_000)))).status).toBe(401);
  expect(await prisma.page.count({ where: { status: "sent" } })).toBe(2);
  const token = createAckToken(page.id, new Date());
  const first = await call(page.id, token);
  expect(first.status).toBe(200);
  const result = await first.json();
  expect(result).toMatchObject({ status: "acknowledged", acknowledgedBy: { name: "Priya" } });
  const again = await call(page.id, token);
  expect([again.status, await again.json()]).toEqual([200, result]);
});
