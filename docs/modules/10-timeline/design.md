# MOD-10 Timeline — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Timeline tab
```
Today
10:02  ⚠  Alert: 5xx error rate > 10% on payments-api   ×14
10:02  ✉  Asha was paged (level 1)
10:06  ✓  Asha acknowledged                    4 min after page
10:09  ●  SEV1 declared automatically
10:15  ✎  Ravi: "Errors started right after v2.14.0"     ★
```
- Vertical line with a lucide icon per group; icon **and** text carry the meaning.
- Absolute times in the user's timezone, relative in a tooltip. Sticky day headings.
- Note input pinned on top; "Set a different time" is optional.
- Filters: `toggle-group` for All, Highlights, Alerts, People, Work, Comms, Notes.
- "Export Markdown" in the overflow menu.

## Behaviour
- Oldest first by default, as it reads like a story; a toggle reverses it and is remembered. While the incident is active, the page opens at the latest entry.
- If the user has scrolled away, new entries wait behind "3 new events".
- Human notes have a light `muted` background; system entries do not.
- The star is a button with `aria-pressed` and a label.
- Edited notes show "edited", which opens earlier versions.
- Long text collapses after 4 lines.

## Components
`toggle-group`, `textarea`, `tooltip`, `dropdown-menu`, `popover`, `separator`.
