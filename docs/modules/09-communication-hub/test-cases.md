# MOD-09 Communication hub — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-9.1-1 | E2E | P0 | A Comms Lead publishes a stakeholder update; it shows on the incident and timeline |
| TC-9.1-2 | Integration | P0 | A Viewer sees stakeholder and public updates but not internal ones, including through the API |
| TC-9.1-3 | Integration | P0 | A Responder who is neither IC nor Comms Lead cannot publish |
| TC-9.1-4 | Integration | P0 | Editing a published update is refused |
| TC-9.2-1 | E2E | P0 | Choosing the "Identified" template fills service, impact and next update time |
| TC-9.2-2 | Unit | P0 | An unfilled or unknown placeholder blocks publishing and is named |
| TC-9.3-1 | Integration | P0 | SEV1 with no update for 30 min: the Comms Lead gets exactly one reminder |
| TC-9.3-2 | Integration | P0 | An update at 29 min resets the clock; no Comms Lead means the IC is reminded |
| TC-9.3-3 | Integration | P0 | No reminders for SEV3, SEV4 or resolved incidents |
| TC-9.4-1 | Integration | P0 | A service subscriber receives in-app and email when an update is published |
| TC-9.4-2 | Integration | P0 | Subscribed to both incident and service: one message |
| TC-9.4-3 | Integration | P0 | A Viewer subscriber is not sent internal updates |
| TC-9.5-1 | E2E | P1 | `/status` works signed out and shows health and public updates |
| TC-9.5-2 | Integration | P1 | The public response contains no internal title, name, alert or service key |
| TC-9.6-1 | E2E | P1 | An AI draft fills the editor with its label and is not published until a person publishes it |
| TC-9.N-1 | Integration | P0 | `<script>` and `javascript:` links in an update are neutralised in app and email |
