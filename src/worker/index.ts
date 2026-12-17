import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { getBoss, QUEUES, type JobData, type QueueName } from "@/lib/jobs";
import { logger } from "@/lib/logger";
import { startTelemetry, withSpan, withTraceparent } from "@/lib/telemetry";
import { crons, handlers } from "./registry";

process.env.OTEL_SERVICE_NAME ??= "incidenthub-worker";
const config = env();
await startTelemetry("incidenthub-worker");
const boss = await getBoss(true);

for (const queue of QUEUES) {
  const handler = handlers[queue] as (d: JobData<QueueName>) => Promise<void>;
  await boss.work<JobData<QueueName>>(queue, { pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs)
      await withTraceparent(job.data?.traceparent, () => withSpan(queue, { "job.id": job.id }, () => handler(job.data ?? {})));
  });
  if (crons[queue]) await boss.schedule(queue, crons[queue]);
}

const instanceId = randomUUID();
async function beat() {
  try {
    const beatAt = new Date();
    await prisma.workerHeartbeat.upsert({ where: { instanceId }, create: { instanceId, beatAt }, update: { beatAt } });
    await prisma.workerHeartbeat.deleteMany({ where: { beatAt: { lt: new Date(Date.now() - 86_400_000) } } });
    if (config.HEARTBEAT_URL) await fetch(config.HEARTBEAT_URL, { signal: AbortSignal.timeout(5000) });
  } catch (err) {
    logger.error({ err }, "heartbeat failed");
  }
}
await beat();
setInterval(beat, 30_000);
logger.info({ queues: QUEUES }, "worker started");

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await boss.stop({ graceful: true, timeout: 10_000 });
    await prisma.$disconnect();
    process.exit(0);
  });
