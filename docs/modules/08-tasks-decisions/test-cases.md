# MOD-08 Tasks & decisions — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-8.1-1 | E2E | P0 | A Responder creates a task, assigns it and completes it |
| TC-8.1-2 | Integration | P0 | Without an owner given, the creator owns it; it cannot be cleared |
| TC-8.1-3 | Integration | P0 | Assigning to a Viewer or deactivated user is refused |
| TC-8.1-4 | Integration | P0 | A Viewer cannot create or change tasks |
| TC-8.2-1 | Integration | P0 | Create, reassign and complete produce three timeline events with the right actors |
| TC-8.2-2 | Integration | P0 | If the timeline write fails, the task change is rolled back |
| TC-8.3-1 | E2E | P0 | A logged decision with its rationale shows on the tab and timeline |
| TC-8.3-2 | Integration | P0 | Editing a decision is refused; a replacement links to the original |
| TC-8.4-1 | E2E | P0 | After resolution, a follow-up with a due date and ticket link is added |
| TC-8.4-2 | Integration | P0 | A follow-up without a due date is refused |
| TC-8.4-3 | Integration | P0 | Resolving with 2 open tasks and choosing "convert" creates 2 follow-ups |
| TC-8.5-1 | E2E | P1 | My tasks shows only my open tasks, overdue first |
