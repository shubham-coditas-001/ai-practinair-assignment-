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
