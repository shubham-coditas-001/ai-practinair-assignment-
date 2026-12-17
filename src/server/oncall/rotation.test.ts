import { expect, it } from "vitest";
import { coverage, resolveOnCall, type Rotation, type RotationUser } from "./rotation";

const u = (name: string, active = true): RotationUser => ({ id: name, name, phone: null, active });
const rot = (users: RotationUser[], o: Partial<Rotation> & { startAt?: Date } = {}): Rotation => ({
  timezone: o.timezone ?? "UTC",
  layers: [{ startAt: o.startAt ?? new Date("2026-01-05T09:00:00Z"), shiftDays: 7, users: users.map((user, position) => ({ user, position })) }],
  overrides: o.overrides ?? [],
});
const at = (r: Rotation, iso: string) => resolveOnCall(r, new Date(iso));
const abc = [u("A"), u("B"), u("C")];

it("TC-3.1-1 weeks 0-3 give A, B, C, A", () => {
  const r = rot(abc);
  expect(["2026-01-06", "2026-01-13", "2026-01-20", "2026-01-27"].map((d) => at(r, `${d}T12:00:00Z`)?.user.name)).toEqual(["A", "B", "C", "A"]);
  expect(at(r, "2026-01-05T08:59:59Z")).toBeNull();
});
it("TC-3.1-2 handover is exact to the second", () => {
  const r = rot(abc);
  expect(at(r, "2026-01-12T08:59:59Z")).toMatchObject({ user: { name: "A" }, until: new Date("2026-01-12T09:00:00Z") });
  expect(at(r, "2026-01-12T09:00:00Z")).toMatchObject({ user: { name: "B" }, until: new Date("2026-01-19T09:00:00Z") });
});
it("TC-3.1-3 handover stays at 09:00 local across clock changes both ways", () => {
  // New York: EST 09:00 = 14:00Z, EDT 09:00 = 13:00Z. Clocks change on 8 March and 1 November 2026.
  const spring = rot(abc, { timezone: "America/New_York", startAt: new Date("2026-03-02T14:00:00Z") });
  expect(at(spring, "2026-03-09T12:59:59Z")?.user.name).toBe("A");
  expect(at(spring, "2026-03-09T13:00:00Z")?.user.name).toBe("B");
  const autumn = rot(abc, { timezone: "America/New_York", startAt: new Date("2026-10-26T13:00:00Z") });
  expect(at(autumn, "2026-11-02T13:59:59Z")).toMatchObject({ user: { name: "A" }, until: new Date("2026-11-02T14:00:00Z") });
  expect(at(autumn, "2026-11-02T14:00:00Z")?.user.name).toBe("B");
});
it("TC-3.1-4 skips deactivated users; null when all are", () => {
  const r = rot([u("A"), u("B", false), u("C")]);
  expect(at(r, "2026-01-13T12:00:00Z")?.user.name).toBe("C");
  expect(at(rot([u("A", false)]), "2026-01-13T12:00:00Z")).toBeNull();
});
it("TC-3.5-1 and TC-3.5-2 overrides apply in their period and the newest wins", () => {
  const ov = (name: string, s: string, e: string, c: string) => ({ user: u(name), startsAt: new Date(s), endsAt: new Date(e), createdAt: new Date(c) });
  const r = rot(abc, {
    overrides: [
      ov("X", "2026-01-06T00:00:00Z", "2026-01-08T00:00:00Z", "2026-01-01T00:00:00Z"),
      ov("Y", "2026-01-07T00:00:00Z", "2026-01-07T12:00:00Z", "2026-01-02T00:00:00Z"),
    ],
  });
  expect(["2026-01-05T23:59:59Z", "2026-01-06T00:00:00Z", "2026-01-07T01:00:00Z", "2026-01-07T12:00:00Z", "2026-01-08T00:00:00Z"].map((t) => at(r, t)?.user.name)).toEqual(["A", "X", "Y", "X", "A"]);
  expect(at(r, "2026-01-06T01:00:00Z")?.until).toEqual(new Date("2026-01-07T00:00:00Z"));
  expect(coverage(r, new Date("2026-01-05T00:00:00Z"), new Date("2026-01-09T00:00:00Z")).map((s) => s.user?.name ?? null)).toEqual([null, "A", "X", "Y", "X", "A"]);
});
