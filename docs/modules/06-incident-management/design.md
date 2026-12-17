# MOD-06 Incident management — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Declare incident** — `dialog`, openable from anywhere:
1. Title, focused and pre-filled from an alert
2. Severity as four `radio-group` cards with a one-line meaning; the suggestion is marked "Suggested"
3. Affected services, pre-filled from an alert
4. "More details" (`collapsible`): impact, start time, IC

Primary button: **Declare SEV2 incident**, following the selection. Below it, who will be paged: "This pages Asha (Payments on-call)."

**Incident list `/incidents`** — number (mono), severity, title, status, services, IC, started, duration. Filters above. Active incidents sort first.

**Header controls** (used by MOD-07)
- Status: `dropdown-menu` offering only legal moves; backward ones ask for a reason.
- Severity: `dialog` with new level and reason.
- Roles: avatar slots. An empty IC on SEV1/2 is a warning-coloured "Assign IC" button, with "Take IC" for oneself.

**Resolve** — `dialog` with resolution summary, open tasks listed as a warning, and "A postmortem will be created, due 24 Dec".

## Behaviour
- The form remembers a draft if closed by accident.
- If a similar open incident exists on the chosen service, show it before declaring: "INC-131 is already open for payments-api."
- A 409 keeps the user's text: "Someone else updated this incident. Review and save again."
- No incidents: "No incidents yet. That's good news."
