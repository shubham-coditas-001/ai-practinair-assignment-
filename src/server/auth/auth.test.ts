import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ctxFor, fakeClock, makeIncident, makeService, makeUser, resetDb } from "@/test/helpers";
import { safeCallbackUrl, withCallback } from "./callback-url";
import { hashPassword, verifyCredentials } from "./credentials";
import { can, type Action, type Resource } from "./permissions";
import { getPreferences, setPreference } from "./preferences";
import { createUserInput, updateUserInput } from "./schemas";
import { changePassword, createUser, getDeactivationImpact, listUsers, resetPassword, setUserActive, updateProfile, updateUser } from "./users";

const PASSWORD = "correct-horse-battery";
const input = (o: object = {}) =>
  createUserInput.parse({ name: "Asha", email: "asha@x.com", role: "RESPONDER", phone: "", timezone: "UTC", teamIds: [], password: PASSWORD, ...o });
const admin = async () => ctxFor(await makeUser({ role: "ADMIN" }));
const edit = (u: { id: string; name: string; email: string }, o: object = {}) =>
  updateUserInput.parse({ id: u.id, name: u.name, email: u.email, role: "RESPONDER", phone: "", timezone: "UTC", teamIds: [], ...o });

beforeEach(resetDb);

describe("sign-in", () => {
  it("TC-1.1-2 wrong password, unknown email and inactive account give the same result", async () => {
    const passwordHash = await hashPassword(PASSWORD);
    const u = await makeUser({ email: "a@x.com", passwordHash });
    await makeUser({ email: "off@x.com", passwordHash, active: false });
    expect(await verifyCredentials("a@x.com", "wrong", "ip")).toBeNull();
    expect(await verifyCredentials("nobody@x.com", PASSWORD, "ip")).toBeNull();
    expect(await verifyCredentials("off@x.com", PASSWORD, "ip")).toBeNull();
    expect(await verifyCredentials(" A@X.com ", PASSWORD, "ip")).toMatchObject({ id: u.id });
  });

  it("TC-1.1-3 stores a bcrypt hash and never returns it", async () => {
    const ctx = await admin();
    const user = await createUser(ctx, input());
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(row.mustChangePassword).toBe(true);
    const seen = JSON.stringify([user, await listUsers(ctx), await prisma.auditLog.findMany()]);
    expect(seen).not.toContain(row.passwordHash);
    expect(seen).not.toContain(PASSWORD);
  });

  it("TC-1.1-4 locks the account and IP for 15 minutes after 5 failures", async () => {
    const clock = fakeClock();
    await makeUser({ email: "a@x.com", passwordHash: await hashPassword(PASSWORD) });
    for (let i = 0; i < 5; i++) expect(await verifyCredentials("a@x.com", "wrong", "1.1.1.1", clock.now)).toBeNull();
    expect(await verifyCredentials("A@x.com", PASSWORD, "1.1.1.1", clock.now)).toBeNull();
    clock.addMinutes(14);
    expect(await verifyCredentials("a@x.com", PASSWORD, "1.1.1.1", clock.now)).toBeNull();
    clock.addMinutes(1);
    expect(await verifyCredentials("a@x.com", PASSWORD, "1.1.1.1", clock.now)).not.toBeNull();
    expect(await prisma.rateLimit.count()).toBe(0);
  });

  it("TC-1.1-4 another IP is not locked, and parallel guesses cannot pass the limit", async () => {
    const clock = fakeClock();
    await makeUser({ email: "a@x.com", passwordHash: await hashPassword(PASSWORD) });
    await Promise.all(Array.from({ length: 8 }, () => verifyCredentials("a@x.com", "wrong", "1.1.1.1", clock.now)));
    expect((await prisma.rateLimit.findMany()).map((r) => r.count)).toEqual([5]);
    expect(await verifyCredentials("a@x.com", PASSWORD, "1.1.1.1", clock.now)).toBeNull();
    expect(await verifyCredentials("a@x.com", PASSWORD, "2.2.2.2", clock.now)).not.toBeNull();
  });

  it("TC-1.1-5 returns only to pages of this site", () => {
    expect(safeCallbackUrl("/incidents/12?tab=tasks")).toBe("/incidents/12?tab=tasks");
    for (const bad of ["//evil.com", "/\\evil.com", "/..//evil.com", "/\t/evil.com", "https://evil.com", "javascript:alert(1)", "/login?x=1", "", null, ["/a"]])
      expect(safeCallbackUrl(bad)).toBe("/");
    expect(withCallback("/login", "/incidents/12?a=1&b=2")).toBe("/login?callbackUrl=%2Fincidents%2F12%3Fa%3D1%26b%3D2");
    expect(withCallback("/login", null)).toBe("/login");
  });
});

describe("permissions", () => {
  it("TC-1.2-1 users admin is refused for a Viewer and a Responder, and changes nothing", async () => {
    const target = await makeUser();
    for (const role of ["VIEWER", "RESPONDER"] as const) {
      const ctx = ctxFor(await makeUser({ role }));
      const calls = [
        () => createUser(ctx, input()),
        () => updateUser(ctx, edit(target, { name: "Changed" })),
        () => setUserActive(ctx, { id: target.id, active: false }),
        () => resetPassword(ctx, { id: target.id, password: PASSWORD }),
        () => listUsers(ctx),
        () => getDeactivationImpact(ctx, target.id),
      ];
      for (const call of calls) await expect((async () => call())()).rejects.toMatchObject({ status: 403 });
    }
    expect(await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).toEqual(target);
    expect(await prisma.user.count()).toBe(3);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("TC-1.2-2 can() matches the permission matrix", () => {
    const me = "me";
    const none: Resource = {};
    const other: Resource = { icId: "x", commsId: "x", ownerId: "x", participantIds: ["x"] };
    // action, facts, responder allowed, viewer allowed
    const cells: [Action, Resource, boolean, boolean][] = [
      ["view", other, true, true], ["report_issue", other, true, true], ["subscribe", other, true, true],
      ["respond", other, true, false],
      ["incident.command", none, true, false], ["incident.command", { icId: me }, true, false], ["incident.command", other, false, false],
      ["incident.revert", none, false, false], ["incident.revert", { icId: me }, true, false], ["incident.revert", other, false, false],
      ["update.publish", none, false, false], ["update.publish", { icId: me }, true, false],
      ["update.publish", { icId: "x", commsId: me }, true, false], ["update.publish", other, false, false],
      ["postmortem.edit", { ownerId: me }, true, false], ["postmortem.edit", { participantIds: [me] }, true, false], ["postmortem.edit", other, false, false],
      ["postmortem.publish", { ownerId: me }, true, false], ["postmortem.publish", { participantIds: [me] }, false, false],
      ["admin", none, false, false],
    ];
    for (const [action, facts, responder, viewer] of cells) {
      const label = `${action} ${JSON.stringify(facts)}`;
      expect(can({ id: me, role: "ADMIN" }, action, facts), label).toBe(true);
      expect(can({ id: me, role: "RESPONDER" }, action, facts), label).toBe(responder);
      expect(can({ id: me, role: "VIEWER" }, action, facts), label).toBe(viewer);
      expect(can(null, action, facts), label).toBe(false);
    }
  });
});

describe("users", () => {
  it("TC-1.3-1 creates a user with teams, who can then change the initial password", async () => {
    const ctx = await admin();
    const team = await prisma.team.create({ data: { name: "Payments" } });
    const user = await createUser(ctx, input({ teamIds: [team.id] }));
    expect(user.teams).toEqual([{ id: team.id, name: "Payments" }]);
    const own = ctxFor(await prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
    const next = "another-long-password";
    await expect(changePassword(own, { current: "wrong", password: next, confirm: next })).rejects.toMatchObject({ fields: { current: expect.any(String) } });
    await changePassword(own, { current: PASSWORD, password: next, confirm: next });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).mustChangePassword).toBe(false);
    expect(await verifyCredentials("asha@x.com", next, "ip")).not.toBeNull();
  });

  it("TC-1.3-3 the last active Admin cannot be demoted or deactivated", async () => {
    const ctx = await admin();
    await makeUser({ role: "ADMIN", active: false });
    await expect(setUserActive(ctx, { id: ctx.actor.id, active: false })).rejects.toMatchObject({ code: "last_admin" });
    await expect(updateUser(ctx, edit(ctx.actor))).rejects.toMatchObject({ code: "last_admin" });
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("TC-1.3-3 two Admins removing each other at once leave one", async () => {
    const [a, b] = [await admin(), await admin()];
    const done = await Promise.allSettled([
      setUserActive(a, { id: b.actor.id, active: false }),
      updateUser(b, edit(a.actor)),
    ]);
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.user.count({ where: { role: "ADMIN", active: true } })).toBe(1);
  });

  it("TC-1.3-4 an email that differs only in case is a field error", async () => {
    const ctx = await admin();
    await createUser(ctx, input());
    await expect(createUser(ctx, input({ email: "ASHA@x.com" }))).rejects.toMatchObject({ status: 422, fields: { email: expect.any(String) } });
    await expect(updateUser(ctx, edit(ctx.actor, { email: "Asha@X.com", role: "ADMIN" }))).rejects.toMatchObject({ fields: { email: expect.any(String) } });
    expect(createUserInput.safeParse({ ...input(), phone: "", password: "elevenchars" }).success).toBe(false);
  });

  it("FR-1.3 deactivation lists the schedules, policies and incidents it affects", async () => {
    const ctx = await admin();
    const user = await makeUser();
    const service = await makeService({ levelUserIds: [user.id] });
    const incident = await makeIncident({ icId: user.id });
    await prisma.schedule.create({
      data: { name: "Payments rota", teamId: service.teamId, layers: { create: { startAt: new Date(), users: { create: { userId: user.id, position: 0 } } } } },
    });
    const impact = await setUserActive(ctx, { id: user.id, active: false });
    expect(impact).toMatchObject({ schedules: ["Payments rota"], incidents: [incident.number] });
    expect(impact?.policies).toHaveLength(1);
  });

  it("FR-1.2 someone with a role on an open incident cannot become a Viewer", async () => {
    const ctx = await admin();
    const user = await makeUser();
    await makeIncident({ icId: user.id });
    await expect(updateUser(ctx, edit(user, { role: "VIEWER" }))).rejects.toMatchObject({ fields: { role: expect.any(String) } });
  });
});

describe("profile", () => {
  it("TC-1.4-2 changes only the signed-in user", async () => {
    const [me, other] = [await makeUser(), await makeUser()];
    await updateProfile(ctxFor(me), { name: "New name", phone: null, timezone: "Asia/Kolkata" });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).toMatchObject({ name: "New name", timezone: "Asia/Kolkata", role: me.role });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).toEqual(other);
  });

  it("FR-1.4 stores a switch, defaults to on, and refuses to turn pages off", async () => {
    const ctx = ctxFor(await makeUser());
    const at = async () => (await getPreferences(ctx)).find((r) => r.event === "update.published")?.channels;
    expect(await at()).toEqual({ in_app: true, email: true });
    await setPreference(ctx, { event: "update.published", channel: "email", enabled: false });
    expect(await at()).toEqual({ in_app: true, email: false });
    await expect(setPreference(ctx, { event: "page", channel: "email", enabled: false })).rejects.toMatchObject({ status: 422 });
    await expect(setPreference(ctx, { event: "nope", channel: "email", enabled: false })).rejects.toMatchObject({ status: 422 });
  });
});
