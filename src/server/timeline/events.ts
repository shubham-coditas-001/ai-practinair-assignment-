import { z } from "zod";

const s = z.string();
const n = z.number();
/** Payload per event type. Names are stored as they were at the time. */
export const EVENTS = {
  "alert.linked": z.object({ alertId: s, title: s, service: s, severity: s, count: n.default(1) }),
  "alert.resolved": z.object({ alertId: s, title: s, service: s }),
  "page.sent": z.object({ pageId: s, user: s, level: n, repeat: n.default(0) }),
  "page.acknowledged": z.object({ pageId: s, user: s }),
  "page.escalated": z.object({ pageId: s, user: s, level: n, reason: z.enum(["timeout", "manual", "nobody_on_call"]) }),
  "page.exhausted": z.object({ level: n }),
  "incident.declared": z.object({ severity: s, automatic: z.boolean() }),
  "incident.status_changed": z.object({ from: s, to: s, reason: s.optional() }),
  "incident.severity_changed": z.object({ from: s, to: s, reason: s }),
  "incident.mitigated": z.object({ mitigated: z.boolean() }),
  "incident.resolved": z.object({ summary: s }),
  "incident.reopened": z.object({ reason: s, previousResolvedAt: s }),
  "incident.start_time_changed": z.object({ from: s, to: s }),
  "incident.field_changed": z.object({ field: s, from: s, to: s }),
  "role.assigned": z.object({ role: s, user: s }),
  "role.removed": z.object({ role: s, user: s }),
  "responder.added": z.object({ user: s }),
  "responder.removed": z.object({ user: s }),
  "task.created": z.object({ taskId: s, title: s, owner: s, followUp: z.boolean() }),
  "task.assigned": z.object({ taskId: s, title: s, owner: s }),
  "task.status_changed": z.object({ taskId: s, title: s, from: s, to: s }),
  "task.deleted": z.object({ taskId: s, title: s }),
  "decision.logged": z.object({ decisionId: s, decision: s, rationale: s }),
  "update.published": z.object({ updateId: s, audience: s, body: s }),
  "update.overdue": z.object({ dueAt: s }),
  "note.added": z.object({ text: s }),
} as const;
export type EventType = keyof typeof EVENTS;
export type EventPayload<T extends EventType> = z.input<(typeof EVENTS)[T]>;
