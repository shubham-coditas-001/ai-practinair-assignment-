# MOD-03 On-call & escalation — spec

**Implements:** FR-3 · **Milestone:** M3 · **Depends on:** MOD-01, MOD-02, MOD-05, MOD-10 · **Data:** `schedules`, `schedule_layers`, `schedule_overrides`, `escalation_policies`, `escalation_levels`, `pages`

## Purpose
Guarantee a human responds. This is the most safety-critical module.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-3.1 | P0 | Admin defines a weekly rotation per team: ordered users, start time, timezone |
| FR-3.2 | P0 | Page and `GET /api/v1/oncall?team=` show who is on call now and when the shift ends |
| FR-3.3 | P0 | Policies have ordered levels, each targeting a schedule or a user, with a timeout in minutes |
| FR-3.4 | P0 | An unacknowledged page moves to the next level after its timeout, with no browser open |
| FR-3.5 | P1 | An override replaces the on-call user for a period |

## Resolving who is on call
1. An active override wins; the most recently created one wins if they overlap.
2. Otherwise `index = whole weeks since start (local time) mod number of users`.
3. Handover stays at the same local hour across daylight-saving changes.
4. Skip deactivated users and take the next in rotation.
5. If nobody can be found, go straight to the next level and notify Admins.

## Page lifecycle
```
sent ──ack──► acknowledged
  └─timeout─► escalated ──► new page at next level
  └─alert or incident resolved──► cancelled
```
- Ack stops the whole chain. It also acks the alert, sets the incident's `acknowledged_at` if empty, and applies the IC rule (D-02).
- The job locks the page row and re-checks its status, so ack and timeout cannot both win.
- `page.sweep` handles overdue pages every minute. The last level follows D-10.
- "Escalate" on a page moves to the next level at once.
- Only one active chain exists per alert or incident.

## Interfaces
- `getOnCall(teamId, at)`, `startPaging({alertId | incidentId, policyId})`, `ackPage`, `escalatePage`, `cancelPages`
- `GET /api/v1/oncall?team=<id>` → `{ team, user: {id, name}, until }`; needs a session
