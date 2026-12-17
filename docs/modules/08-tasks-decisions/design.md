# MOD-08 Tasks & decisions — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Tasks & decisions tab** — two columns on desktop, stacked on mobile.

*Tasks:* an always-visible quick-add row: type a title, press Enter, and it is created with you as owner. Each row has a status control, title, owner avatar (click to reassign) and due time. Groups: In progress, To do, Done (collapsed).

*Decisions:* newest first. Each card shows the decision in bold, then "Why: …", person and time. "Log decision" opens a `dialog` with both fields required. A replaced decision is muted and marked "Replaced".

**My tasks `/tasks`** — grouped Overdue, Due soon, Later, each with an incident link and severity.

**Follow-ups** — the same rows with a due date and ticket link; also shown in the postmortem.

## Components
`checkbox` for done, `dropdown-menu` for status, `command` for owner, `calendar`, `card`.

## Behaviour
- Status changes are optimistic and revert with a toast on failure.
- A list, not a kanban board: faster to scan and works on phones.
- Overdue shows text as well as colour: "Overdue by 2 h".
- Empty: "No tasks yet. Add the first action above."
