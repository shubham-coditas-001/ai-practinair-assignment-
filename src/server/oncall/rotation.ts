import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";

export type RotationUser = { id: string; name: string; phone: string | null; active: boolean };
export type Rotation = {
  timezone: string;
  layers: { startAt: Date; shiftDays: number; users: { position: number; user: RotationUser }[] }[];
  overrides: { id?: string; startsAt: Date; endsAt: Date; createdAt: Date; user: RotationUser }[];
};
export type Segment = { start: Date; end: Date; user: RotationUser | null; override: boolean };

const DAY = 86_400_000;

/** Start of shift n. Adds calendar days in local time, so the handover hour survives clock changes. */
export function handover(startAt: Date, shiftDays: number, timezone: string, n: number): Date {
  return new Date(addDays(new TZDate(startAt, timezone), n * shiftDays).getTime());
}

function shiftIndex(startAt: Date, shiftDays: number, tz: string, at: Date): number {
  let n = Math.floor((at.getTime() - startAt.getTime()) / (shiftDays * DAY));
  while (handover(startAt, shiftDays, tz, n + 1) <= at) n++;
  while (n > 0 && handover(startAt, shiftDays, tz, n) > at) n--;
  return n;
}

/** Who holds the shift at an instant, and the next instant at which that could change. */
function slotAt(r: Rotation, at: Date): { user: RotationUser | null; override: boolean; next: Date | null; handover: Date | null } {
  const boundaries = [...r.overrides.flatMap((o) => [o.startsAt, o.endsAt]), ...r.layers.map((l) => l.startAt)];
  const layer = r.layers.filter((l) => l.startAt <= at && l.users.length).sort((a, b) => +b.startAt - +a.startAt)[0];
  let user: RotationUser | null = null;
  let end: Date | null = null;
  if (layer) {
    const n = shiftIndex(layer.startAt, layer.shiftDays, r.timezone, at);
    end = handover(layer.startAt, layer.shiftDays, r.timezone, n + 1);
    boundaries.push(end);
    const users = [...layer.users].sort((a, b) => a.position - b.position);
    for (let k = 0; k < users.length && !user; k++) {
      const u = users[(n + k) % users.length].user;
      if (u.active) user = u;
    }
  }
  const override = r.overrides
    .filter((o) => o.startsAt <= at && at < o.endsAt && o.user.active)
    .sort((a, b) => +b.createdAt - +a.createdAt)[0];
  const next = boundaries.filter((b) => b > at).sort((a, b) => +a - +b)[0] ?? null;
  return { user: override?.user ?? user, override: !!override, next, handover: end };
}

/** The person on call at an instant and when their shift ends. Null when nobody is. */
export function resolveOnCall(r: Rotation, at: Date): { user: RotationUser; until: Date; override: boolean } | null {
  const first = slotAt(r, at);
  if (!first.user) return null;
  let slot = first;
  for (let i = 0; i < 200; i++) {
    if (!slot.next) break;
    const after = slotAt(r, slot.next);
    const regularHandover = !slot.override && !after.override && +slot.next === +(slot.handover ?? 0);
    if (after.user?.id !== first.user.id || regularHandover) return { user: first.user, until: slot.next, override: first.override };
    slot = after;
  }
  return { user: first.user, until: slot.next ?? new Date(at.getTime() + 7 * DAY), override: first.override };
}

/** Continuous segments between two instants, including gaps (user null). */
export function coverage(r: Rotation, from: Date, to: Date): Segment[] {
  const out: Segment[] = [];
  for (let at = from; at < to; ) {
    const s = slotAt(r, at);
    const end = s.next && s.next < to ? s.next : to;
    const last = out.at(-1);
    if (last && last.user?.id === s.user?.id && last.override === s.override) last.end = end;
    else out.push({ start: at, end, user: s.user, override: s.override });
    at = end;
  }
  return out;
}
