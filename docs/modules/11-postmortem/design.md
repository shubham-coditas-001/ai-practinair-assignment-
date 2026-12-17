# MOD-11 Postmortem — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**List `/postmortems`** — incident, severity, owner, status, due date, open action items. Default filter: not published, soonest due first.

**Editor** — incident tab, also at `/postmortems/[id]`. Left: sticky section list with completion marks. Centre: the document, at most 72 characters wide. Right (from `xl`): comments; below that, a `sheet`.

Top bar: status, owner, "Due Thu 24 Dec", "Saved 10 s ago", and one primary action by state: Request review → Publish.

## Section guidance
Each empty section shows a prompt that steers toward systems, not people:
- Root cause: "What in the system allowed this to happen?"
- What went wrong: "What slowed us down? Describe conditions, not people."
- Lessons learned: "What would we want another team to know?"

A dismissible note tops each draft: "Postmortems are blameless. Assume everyone acted reasonably with what they knew."

## Behaviour
- Automatic sections carry an "Auto-filled" label and cannot be typed into; people can add commentary below them.
- AI text appears in `AiDraftBanner` beside the section with Insert and Discard; it never overwrites.
- If publishing is blocked, list what is missing with links to each section.
- Overdue shows as text and colour.
- The published view is clean for reading and printing.

## Components
`textarea` with Markdown preview, `badge`, `sheet`, `progress`, `alert`, `avatar`.
