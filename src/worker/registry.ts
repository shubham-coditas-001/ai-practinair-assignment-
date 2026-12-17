import type { JobData, QueueName } from "@/lib/jobs";

/** One handler per queue. Handlers must be idempotent. Owners replace the bodies. */
export const handlers: { [Q in QueueName]: (data: JobData<Q>) => Promise<void> } = {
  "notification.deliver": async (d) => (await import("@/server/notifications/jobs")).deliver(d),
  "page.escalate": async (d) => (await import("@/server/oncall/jobs")).escalate(d),
  "page.sweep": async () => (await import("@/server/oncall/jobs")).sweep(),
  "update.reminder": async () => (await import("@/server/comms/jobs")).remind(),
  "postmortem.reminder": async () => (await import("@/server/postmortem/jobs")).remind(),
  "uptime.check": async () => void (await (await import("@/server/alerts/uptime")).runUptimeChecks()),
};

export const crons: Partial<Record<QueueName, string>> = {
  "page.sweep": "* * * * *",
  "update.reminder": "* * * * *",
  "postmortem.reminder": "*/15 * * * *",
  "uptime.check": "* * * * *",
};
