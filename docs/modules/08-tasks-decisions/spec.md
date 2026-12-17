# MOD-08 Tasks & decisions — spec

**Implements:** FR-8 · **Milestone:** M4 · **Depends on:** MOD-05, MOD-06, MOD-10 · **Data:** `tasks`, `decisions`

## Purpose
No action is lost or ownerless, and every decision keeps its reason.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-8.1 | P0 | Tasks have a title, owner, status (todo, in progress, done) and optional due time |
| FR-8.2 | P0 | Task creation, assignment and status changes appear on the timeline |
| FR-8.3 | P0 | Decisions record what, who, why and when |
| FR-8.4 | P0 | Follow-ups have an owner, due date and optional ticket link, and can be added after resolution |
| FR-8.5 | P1 | "My tasks" lists the user's open tasks across incidents |

## Rules
- **Owner is required**, because the KPI is 100% owned. It defaults to the creator.
- Owners must be active Responders or Admins. Assigning someone notifies them, but does not page them.
- `is_follow_up` separates post-incident work. Follow-ups need a due date; live tasks do not.
- On resolve, open tasks can be converted to follow-ups in one step.
- Overdue means past due and not done.
- Decisions cannot be edited or deleted. A correction is a new decision that links to the one it replaces.
- Deleting a task is a soft delete, recorded on the timeline.
- Ticket links are plain `http(s)` URLs; there is no sync in MVP.

## Interfaces
- `createTask`, `updateTask`, `setTaskStatus`, `convertToFollowUps`, `logDecision`
- `listMyTasks(userId)`, `getFollowUpStats(period)` for MOD-12

`decisions` needs one extra column: `supersedes_id`.
