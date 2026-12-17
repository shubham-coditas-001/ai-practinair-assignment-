import type { IncidentSeverity } from "@prisma/client";
import { CADENCE_MIN } from "@/server/incidents/cadence";

/** All incident time formulas (D-04). Null when a timestamp is missing. Results are milliseconds. */
export type IncidentTimes = {
  startedAt: Date; detectedAt: Date; declaredAt: Date; mitigatedAt: Date | null; resolvedAt: Date | null;
  firstPage?: { sentAt: Date } | null;
  /** When the chain was first acknowledged. */
  firstAckAt?: Date | null;
};
const diff = (a: Date | null | undefined, b: Date | null | undefined) => (a && b ? Math.max(0, a.getTime() - b.getTime()) : null);

export function incidentMetrics(i: IncidentTimes) {
  return {
    ttd: diff(i.detectedAt, i.startedAt),
    tta: diff(i.firstAckAt, i.firstPage?.sentAt),
    ttm: diff(i.mitigatedAt, i.declaredAt),
    ttr: diff(i.resolvedAt, i.declaredAt),
  };
}

export type Stat = { mean: number | null; median: number | null; sample: number; total: number };
/** Missing values are left out, never counted as zero. */
export function stat(values: (number | null)[]): Stat {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  const at = (n: number) => v[n] ?? 0;
  if (!v.length) return { mean: null, median: null, sample: 0, total: values.length };
  const mid = v.length >> 1;
  return {
    mean: v.reduce((a, b) => a + b, 0) / v.length,
    median: v.length % 2 ? at(mid) : (at(mid - 1) + at(mid)) / 2,
    sample: v.length,
    total: values.length,
  };
}

export type Ratio = { part: number; total: number };
export const percent = (r: Ratio): number | null => (r.total ? Math.round((r.part / r.total) * 100) : null);

const MIN_TREND_SAMPLE = 3;
/** Change of the mean in percent; negative is faster. Null when either side has too few values. */
export function trend(current: Stat, previous: Stat): number | null {
  if (current.sample < MIN_TREND_SAMPLE || previous.sample < MIN_TREND_SAMPLE || !previous.mean || current.mean === null) return null;
  return Math.round(((current.mean - previous.mean) / previous.mean) * 100);
}

/** Intervals that had an update, of the full intervals expected between `declaredAt` and `end`. */
export function cadence(severity: IncidentSeverity, declaredAt: Date, end: Date, updates: Date[]): Ratio {
  const minutes = CADENCE_MIN[severity];
  if (!minutes) return { part: 0, total: 0 };
  const index = (d: Date) => Math.floor((d.getTime() - declaredAt.getTime()) / (minutes * 60_000));
  const total = Math.max(0, index(end));
  return { part: new Set(updates.map(index).filter((n) => n >= 0 && n < total)).size, total };
}
