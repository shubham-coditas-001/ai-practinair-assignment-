# MOD-02 Service catalog — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Services `/services`** — table: health dot and label, name with key in mono, owner team, tier `badge`, customer-facing icon with label, on call now. Filters: team, tier, health.

**Service detail `/services/[key]`** — header: name, health, tier, owner, "Open runbook". `tabs`:
- Overview: description, who is on call, escalation policy
- Dependencies: two lists, "Depends on" and "Used by"
- Activity: recent incidents, alerts and deploys

**Teams `/teams`, `/teams/[id]`** — cards with member avatars; detail shows members, services and schedule.

## Components
`table`, `tabs`, `sheet` for editing, `command` combobox for dependencies, `switch` for customer-facing.

## Behaviour
- The key is suggested from the name. Helper text: "Monitors send this key. It cannot be changed later."
- Dependencies are lists, not a graph: easier to read, keyboard-friendly and usable on mobile.
- Tier badges use `outline` and neutral colour, so tier is not mistaken for severity.
- Empty catalog: "Add your first service so alerts can reach the right team."
