import type { Db } from "./db";

/** Postgres channel carrying {incidentId?, userId?, type}. Only hints: clients refetch (D-22). */
export const REALTIME_CHANNEL = "incidenthub";
export type RealtimeHint = { incidentId?: string; userId?: string; type: string };

/** Sent on commit when db is a transaction. */
export async function emitHint(db: Db, hint: RealtimeHint) {
  await db.$executeRaw`SELECT pg_notify(${REALTIME_CHANNEL}, ${JSON.stringify(hint)})`;
}
