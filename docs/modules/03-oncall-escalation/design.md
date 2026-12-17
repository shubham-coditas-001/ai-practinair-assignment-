# MOD-03 On-call & escalation — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**On-call now `/oncall`** — one card per team: avatar, name, "until Mon 09:00", who is next. Phone number is a `tel:` link. The signed-in user's own card comes first.

**Schedule `/oncall/[team]`** — four-week calendar strip with a colour-and-name band per person; overrides are hatched and labelled. Actions: "Edit rotation", "Add override".

**Policies `/admin/escalation`** — vertical steps:
```
1  Payments on-call      wait 5 min
      ↓ if not acknowledged
2  Payments secondary    wait 10 min
      ↓ if not acknowledged
3  Priya S. (manager)    wait 15 min, then repeat up to 3 times
```

**Active page banner** — if the signed-in user has an unanswered page, a persistent `alert` tops every screen: severity, title, escalation countdown, **Acknowledge** (primary), Escalate (secondary).

## Behaviour
- Reordering has Move up / Move down buttons as well as dragging.
- Preview the next four handovers before saving a rotation.
- A gap in coverage shows a warning: "Nobody is on call from Fri 18:00 to Mon 09:00."
- On mobile, Acknowledge is full width at the bottom of the screen.
- Acknowledge needs no confirmation. Escalate does, naming who is paged next.
