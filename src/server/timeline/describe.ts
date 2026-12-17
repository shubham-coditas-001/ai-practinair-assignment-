import { EVENTS, type EventPayload, type EventType } from "./events";

export type EventGroup = "alert" | "page" | "incident" | "people" | "work" | "comms" | "note";
const GROUP: Record<string, EventGroup> = {
  alert: "alert", page: "page", incident: "incident", role: "people", responder: "people",
  task: "work", decision: "work", update: "comms", note: "note",
};
export const groupOf = (type: string): EventGroup => GROUP[type.split(".")[0]] ?? "incident";

const ROLE: Record<string, string> = { IC: "Incident Commander", COMMS: "Comms Lead", SCRIBE: "Scribe", RESPONDER: "Responder" };
const human = (v: string) => v.replaceAll("_", " ");
const utc = (iso: string) => (iso ? `${iso.slice(0, 16).replace("T", " ")} UTC` : "unknown");
const by = (actor: string | null) => (actor ? ` by ${actor}` : "");

type Text = { [T in EventType]: (p: ReturnType<(typeof EVENTS)[T]["parse"]>, actor: string | null) => string };
/** One sentence per event type. A null actor is the system. */
const TEXT: Text = {
  "alert.linked": (p) => `Alert: ${p.title} on ${p.service} (${p.severity})${p.count > 1 ? ` ×${p.count}` : ""}`,
  "alert.resolved": (p) => `Alert resolved: ${p.title} on ${p.service}`,
  "page.sent": (p) => `${p.user} was paged (level ${p.level}${p.repeat ? `, repeat ${p.repeat}` : ""})`,
  "page.acknowledged": (p) => `${p.user} acknowledged`,
  "page.escalated": (p) =>
    ({
      timeout: `${p.user} did not answer. Escalated from level ${p.level}`,
      manual: `Escalated from ${p.user} (level ${p.level})`,
      nobody_on_call: `Nobody was on call at level ${p.level}. Escalated`,
    })[p.reason],
  "page.exhausted": (p) => `Escalation exhausted: nobody answered at level ${p.level}`,
  "incident.declared": (p, a) => `${p.severity} declared${p.automatic ? " automatically" : by(a)}`,
  "incident.status_changed": (p, a) => `Status changed from ${p.from} to ${p.to}${by(a)}${p.reason ? `: ${p.reason}` : ""}`,
  "incident.severity_changed": (p, a) => `Severity changed from ${p.from} to ${p.to}${by(a)}: ${p.reason}`,
  "incident.mitigated": (p, a) => `${p.mitigated ? "Marked as mitigated" : "Mitigation withdrawn"}${by(a)}`,
  "incident.resolved": (p, a) => `Resolved${by(a)}: ${p.summary}`,
  "incident.reopened": (p, a) => `Reopened${by(a)}: ${p.reason} (was resolved ${utc(p.previousResolvedAt)})`,
  "incident.start_time_changed": (p, a) => `Start time moved from ${utc(p.from)} to ${utc(p.to)}${by(a)}`,
  "incident.field_changed": (p, a) => `${p.field[0]?.toUpperCase() ?? ""}${p.field.slice(1)} changed${by(a)}${p.from ? ` from "${p.from}"` : ""} to "${p.to}"`,
  "role.assigned": (p) => `${p.user} became ${ROLE[p.role] ?? p.role}`,
  "role.removed": (p) => `${p.user} is no longer ${ROLE[p.role] ?? p.role}`,
  "responder.added": (p) => `${p.user} joined as a responder`,
  "responder.removed": (p) => `${p.user} left the incident`,
  "task.created": (p, a) => `${p.followUp ? "Follow-up" : "Task"} created${by(a)}: ${p.title} (${p.owner})`,
  "task.assigned": (p) => `Task assigned to ${p.owner}: ${p.title}`,
  "task.status_changed": (p) => `Task "${p.title}" moved from ${human(p.from)} to ${human(p.to)}`,
  "task.deleted": (p, a) => `Task deleted${by(a)}: ${p.title}`,
  "decision.logged": (p, a) => `Decision${by(a)}: ${p.decision}. Why: ${p.rationale}`,
  "update.published": (p, a) => `Update for ${p.audience} published${by(a)}: ${p.body}`,
  "update.overdue": (p) => `Status update overdue (was due ${utc(p.dueAt)})`,
  "note.added": (p, a) => `${a ?? "Note"}: ${p.text}`,
};

export function describeEvent(type: string, payload: unknown, actor: string | null): string {
  if (!(type in EVENTS)) return human(type);
  const t = type as EventType;
  const parsed = EVENTS[t].safeParse(payload);
  // The map guarantees that the function matches the schema of the same key.
  return parsed.success ? (TEXT[t] as (p: unknown, a: string | null) => string)(parsed.data, actor) : human(type);
}
export type { EventPayload };
