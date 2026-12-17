# MOD-14 Simulator & seed — design

Inherits the [parent design guide](../../design/DESIGN_GUIDE.md).

## Simulator `/admin/simulator`
- Permanent `alert` on top: "Simulator. Alerts sent here page the people on call in this environment."
- **Scenarios:** a card for each, with a title, one sentence, "What should happen", and **Run**.
- **Custom alert:** form with service, severity, title, fingerprint and firing/resolved, beside a live JSON preview with Copy as `curl`.
- **Custom deploy:** service, version, author.
- **Result log:** newest first, with time, request, HTTP status and links: "202 · View alert · View INC-143".

## Behaviour
- Run shows progress for multi-step scenarios: "Step 2 of 3: sending alert".
- Expected results stay visible beside actual ones, so a presenter can narrate.
- Errors show the real status and message, as a monitoring tool would see them.

## Components
`card`, `form`, `select`, `radio-group`, `alert`, `table`, `button`.

The seed script has no UI. It prints a short summary and the demo emails, never passwords.
