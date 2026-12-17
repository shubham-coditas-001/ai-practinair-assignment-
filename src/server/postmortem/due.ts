import { TZDate } from "@date-fns/tz";
import { isTimeZone } from "@/lib/time";

const WORKING_DAYS = 5;
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const inZone = (at: Date, tz: string) => new TZDate(at.getTime(), isTimeZone(tz) ? tz : "UTC");

/** Moves by whole working days (Monday to Friday), keeping the local time. */
export function addWorkingDays(at: Date, days: number, tz: string): Date {
  const d = inZone(at, tz);
  const step = Math.sign(days);
  for (let left = Math.abs(days); left > 0; ) {
    d.setDate(d.getDate() + step);
    if (!isWeekend(d)) left--;
  }
  return new Date(d.getTime());
}

/** Five working days after the resolve, at the end of that day for the owner (D-12). */
export function postmortemDueAt(resolvedAt: Date, tz: string): Date {
  const d = inZone(addWorkingDays(resolvedAt, WORKING_DAYS, tz), tz);
  d.setHours(23, 59, 59, 999);
  return new Date(d.getTime());
}
