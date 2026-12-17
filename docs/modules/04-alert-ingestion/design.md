# MOD-04 Alert ingestion — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Screens
**Alerts `/alerts`** — table: severity badge, title, service chip, source, status, `×14` count, last seen, incident link. Default filter: open. Row actions: Acknowledge, **Declare incident**.

**Alert detail** — `sheet` over the list: description, first and last seen, count, fingerprint (mono, copy button), why triage chose its outcome ("Rule 2: critical alert"), page history, raw payload in a `collapsible`.

**Report an issue** — `dialog`: What is wrong? (title), service, how bad is it?, details. Severity is asked in plain words:
| Shown | Stored |
|---|---|
| "Completely down" | critical |
| "Partly broken" | high |
| "Minor or slow" | warning |

**Integrations `/admin/integrations`** — table: name, type, bound service, last used, status. Creating one shows the key **once**, with Copy and a ready-to-run `curl` sample.

**Triage rules `/admin/triage`** — ordered, read-only in MVP; editable when the P1 is built.

## Behaviour
- Repeats update the count in place; rows do not jump to the top.
- If the alert already has an incident, "Declare" becomes "View INC-123".
- No alerts: "All quiet. No open alerts." No integrations at all: "Connect a monitoring tool to receive alerts."
- Revoking a key uses `alert-dialog`: "Alerts from this tool will be rejected immediately."
