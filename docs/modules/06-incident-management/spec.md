# MOD-06 Incident management — spec

**Implements:** FR-6 · **Milestone:** M3 (declare service in M2) · **Depends on:** MOD-02, MOD-03, MOD-05, MOD-10 · **Data:** `incidents`, `incident_services`, `incident_roles`

## Purpose
Own the incident record and its lifecycle. Only this module writes incident status, severity and roles.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-6.1 | P0 | An incident can be declared from an alert, a form, or automatically, in under 30 s and at most 3 clicks |
| FR-6.2 | P0 | Every PRD field is stored, including all lifecycle timestamps |
| FR-6.3 | P0 | Status follows the transitions below, with a separate Mitigated flag |
| FR-6.4 | P0 | IC, Comms Lead, Scribe and Responders can be assigned; SEV1/2 need an IC (D-02) |
| FR-6.5 | P0 | Responders are added by user, or by team, which pages that team's on-call |
| FR-6.6 | P0 | Severity changes need a reason and are logged |
| FR-6.7 | P1 | A placeholder war-room link is generated and can be replaced |
| FR-6.8 | P0 | The list filters by status, severity, service and date, with text search |
| FR-6.9 | P2 | Duplicates can be merged into a primary incident |

## Severity
| Level | Meaning | Update every |
|---|---|---|
| SEV1 | Critical customer-facing outage | 30 min |
| SEV2 | Major degradation, or an internal critical outage | 60 min |
| SEV3 | Minor impact, workaround exists | none |
| SEV4 | Cosmetic or low risk | none |

## Transitions
| From | Forward | Backward (reason needed) |
|---|---|---|
| Investigating | Identified, Monitoring, Resolved | none |
| Identified | Monitoring, Resolved | Investigating |
| Monitoring | Resolved | Investigating, Identified |
| Resolved | none | Investigating (reopen) |

## Rules
- Timestamps: from an alert, `started_at` = earliest `occurred_at` and `detected_at` = its receipt time. Manual: both default to now, and `started_at` can be set earlier. `started_at` never moves later.
- Required at declaration: title, severity, at least one service. Everything else can wait.
- Resolve asks for a short resolution summary. It sets `resolved_at`, sets `mitigated_at` if empty, cancels pages and, for SEV1/2, creates the postmortem in the same transaction. Open tasks warn but do not block.
- Reopening clears `resolved_at`, keeps the postmortem and returns it to Draft. The earlier time stays on the timeline.
- Exactly one IC, Comms Lead and Scribe; assigning a new one hands over. One person may hold several roles.
- Raising severity to SEV1/2 starts paging if nobody has acknowledged, and requires an IC.
- Concurrent edits use a version check; a stale edit returns 409.
- Incidents are soft-deleted, by Admin only. Numbers are never reused.
- Merging moves alerts and services to the primary and closes the duplicate with a link. It is excluded from metrics.

## Interfaces
- `declareIncident`, `changeStatus`, `changeSeverity`, `setMitigated`, `assignRole`, `addResponders`, `updateIncident`, `mergeIncident`
- `GET /api/v1/incidents`, `GET /api/v1/incidents/:id`
