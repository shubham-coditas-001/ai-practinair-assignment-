import { TZDate } from "@date-fns/tz";
import { isTimeZone } from "@/lib/time";

const startOfDay = (at: Date, tz: string) => {
  const d = new TZDate(at.getTime(), isTimeZone(tz) ? tz : "UTC");
  d.setHours(0, 0, 0, 0);
  return d;
};

/** The last `days` calendar days including today, in the viewer's timezone. `to` is exclusive. */
export function lastDays(now: Date, days: number, tz: string): { from: Date; to: Date } {
  const from = startOfDay(now, tz);
  from.setDate(from.getDate() - (days - 1));
  const to = startOfDay(now, tz);
  to.setDate(to.getDate() + 1);
  return { from: new Date(from.getTime()), to: new Date(to.getTime()) };
}

/** Monday of each week that touches the period. */
export function weekStarts(from: Date, to: Date, tz: string): Date[] {
  const d = startOfDay(from, tz);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const out: Date[] = [];
  while (d.getTime() < to.getTime()) {
    out.push(new Date(d.getTime()));
    d.setDate(d.getDate() + 7);
  }
  return out;
}
