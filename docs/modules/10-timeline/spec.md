# MOD-10 Timeline — spec

**Implements:** FR-10 · **Milestone:** M2 (writer), M4 (UI) · **Depends on:** MOD-01 · **Data:** `timeline_events`, `timeline_event_revisions`

## Purpose
Write history as it happens, so nobody reconstructs it from memory.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-10.1 | P0 | Every event type below is recorded automatically |
| FR-10.2 | P0 | Users add notes and highlight important entries |
| FR-10.3 | P0 | The first entry is the first signal, at the alert's `occurred_at` |
| FR-10.4 | P1 | Entries are append-only; note edits keep every version |
| FR-10.5 | P1 | The timeline exports as Markdown |

## Event types
| Group | Types |
|---|---|
| Alert | `alert.linked`, `alert.repeated`, `alert.resolved` |
| Page | `page.sent`, `page.acknowledged`, `page.escalated`, `page.exhausted` |
| Incident | `incident.declared`, `.status_changed`, `.severity_changed`, `.mitigated`, `.resolved`, `.reopened`, `.start_time_changed`, `.field_changed` |
| People | `role.assigned`, `role.removed`, `responder.added`, `responder.removed` |
| Work | `task.created`, `task.assigned`, `task.status_changed`, `task.deleted`, `decision.logged` |
| Comms | `update.published`, `update.overdue` |
| Human | `note.added` |

## Rules
- `recordEvent(tx, …)` requires the caller's transaction: no change without history, and no history without a change.
- Payloads are typed per event with Zod and store names and values **as they were**, so later renames do not alter history.
- Sort by `occurred_at`, then insertion order. `occurred_at` (when it happened) is separate from `created_at` (when recorded). A back-dated note is marked "added later".
- `alert.repeated` is collapsed: one entry per alert, updated with the count. This is the only system entry that changes, and it prevents alert storms burying everything else.
- System entries cannot be edited or deleted. Notes can be edited by their author, with revisions kept. A database trigger blocks deletes.
- A null actor means the system acted.
- Every write emits a `NOTIFY` (D-22).
- Entries before declaration, such as the first alert and page, attach when the incident is created.
- Internal updates are hidden from Viewers here too (MOD-09).

Build the append-only rule in M2 even though it is P1: adding it later would leave an unreliable early history.

## Interfaces
- `recordEvent(tx, {incidentId, type, actorId, payload, occurredAt})`
- `addNote`, `editNote`, `setHighlighted`, `listEvents`, `exportMarkdown`
