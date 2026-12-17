import { Client } from "pg";
import { logger } from "@/lib/logger";
import { REALTIME_CHANNEL, type RealtimeHint } from "@/lib/realtime";

type Subscriber = { onHint: (h: RealtimeHint) => void; onLost: () => void };
type Listener = { subscribers: Set<Subscriber>; ready?: Promise<void> };

/** One LISTEN connection per process, on the direct URL because poolers drop LISTEN. */
const g = globalThis as unknown as { realtimeListener?: Listener };
const listener = (g.realtimeListener ??= { subscribers: new Set() });

async function connect() {
  const client = new Client({ connectionString: process.env.DATABASE_DIRECT_URL, keepAlive: true, connectionTimeoutMillis: 5000 });
  let lost = false;
  /** Ends every stream. Browsers then reconnect, which opens a new connection and refetches what was missed. */
  const onLost = (err?: Error) => {
    if (lost) return;
    lost = true;
    logger.warn({ err }, "realtime listener lost");
    listener.ready = undefined;
    const ended = [...listener.subscribers];
    listener.subscribers.clear();
    for (const s of ended) s.onLost();
    void client.end().catch(() => {});
  };
  client.on("error", onLost);
  client.on("end", () => onLost());
  client.on("notification", (n) => {
    let hint: RealtimeHint;
    try {
      hint = JSON.parse(n.payload ?? "");
    } catch {
      return;
    }
    for (const s of listener.subscribers) s.onHint(hint);
  });
  try {
    await client.connect();
    await client.query(`LISTEN ${REALTIME_CHANNEL}`);
  } catch (e) {
    onLost(e as Error);
    throw e;
  }
}

/** Resolves once hints are flowing. Returns the unsubscribe function. */
export async function subscribeHints(s: Subscriber): Promise<() => void> {
  listener.ready ??= connect();
  await listener.ready;
  listener.subscribers.add(s);
  return () => void listener.subscribers.delete(s);
}
