# MOD-07 Situation awareness — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md). These are the two most important screens.

## Incident page `/incidents/[number]`
```
┌───────────────────────────────────────────────────────────────┐
│ [SEV1] INC-142 Payments failing at checkout        ● Live      │
│ ◦ Investigating   1h 04m   IC Asha   Comms [Assign]   Scribe – │
│ [Change status] [Post update] [More ▾]                         │
├───────────────────────────────────────────────────────────────┤
│ Overview │ Timeline │ Tasks & decisions │ Updates │ Postmortem │
├──────────────────────────────────┬────────────────────────────┤
│ Customer impact                  │ Affected services, runbooks│
│ Latest update · next due 12 min  │ Possible causes (deploys)  │
│ Open tasks                       │ Blast radius               │
│ Recent timeline                  │ Linked alerts              │
│                                  │ Similar incidents          │
└──────────────────────────────────┴────────────────────────────┘
```
- The header is sticky. On mobile it shrinks to severity, number, status and timer, with the main action fixed at the bottom.
- Below `lg` the right column moves under the left, with Affected services and Possible causes directly after Customer impact.
- Each tab has its own URL. Postmortem appears once one exists.

## Home `/`
1. Active incident cards with severity, title, timer, IC, and "update overdue" if so
2. Open alerts, top 10
3. On call now, and my open tasks

With nothing active: "All systems normal", then days since the last SEV1/2.

## Components
`card`, `tabs`, `badge`, `tooltip`, `skeleton`, `alert`, `scroll-area`.

## Behaviour
- A severity change or resolution made by someone else shows a short toast and is announced to screen readers; smaller changes update quietly.
- Possible causes: "v2.14.0 deployed 12 min before start, by dkumar". Heading: "Possible causes".
- The severity colour is a thin top border and the badge, never the whole background.
