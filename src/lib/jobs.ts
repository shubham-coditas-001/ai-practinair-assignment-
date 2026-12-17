import { fromPrisma, PgBoss } from "pg-boss";
import type { Ctx } from "./ctx";
import { currentTraceparent } from "./telemetry";

/** Job payloads by queue name. Add new queues here. Crons are registered in src/worker/registry.ts. */
export type JobMap = {
  "notification.deliver": { deliveryId: string };
  "page.escalate": { pageId: string };
  "page.sweep": object;
  "update.reminder": object;
  "postmortem.reminder": object;
  "uptime.check": object;
};
export type QueueName = keyof JobMap;
export const QUEUES: QueueName[] = ["notification.deliver", "page.escalate", "page.sweep", "update.reminder", "postmortem.reminder", "uptime.check"];
export type JobData<Q extends QueueName> = JobMap[Q] & { traceparent?: string };

const g = globalThis as unknown as { boss?: Promise<PgBoss> };

/** One started instance per process. Only the worker supervises and schedules. */
export function getBoss(worker = false): Promise<PgBoss> {
  g.boss ??= (async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_DIRECT_URL!, supervise: worker, schedule: worker, max: 4 });
    boss.on("error", (e) => console.error("pg-boss", e));
    await boss.start();
    for (const q of QUEUES) await boss.createQueue(q);
    return boss;
  })().catch((e) => {
    g.boss = undefined;
    throw e;
  });
  return g.boss;
}

/** Adds a job inside ctx's transaction, so it exists only if the change commits. */
export async function enqueue<Q extends QueueName>(
  ctx: Ctx,
  queue: Q,
  data: JobMap[Q],
  opts: { startAfter?: Date; retryLimit?: number; retryDelay?: number; retryBackoff?: boolean } = {},
) {
  const boss = await getBoss();
  await boss.send(queue, { ...data, traceparent: currentTraceparent() }, { ...opts, db: fromPrisma(ctx.db) });
}
