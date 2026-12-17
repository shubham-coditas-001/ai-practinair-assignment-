# MOD-06 Incident management — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-6.1-1 | E2E | P0 | From an alert, declaring takes at most 3 clicks and links the alert |
| TC-6.1-2 | E2E | P0 | Declaring by form with title, severity and service opens the new incident |
| TC-6.1-3 | Integration | P0 | Auto-declared SEV1 has no IC; the first person to ack becomes IC |
| TC-6.1-4 | Integration | P0 | Declaring twice from one alert returns the existing incident |
| TC-6.2-1 | Integration | P0 | A full lifecycle fills every timestamp in the right order |
| TC-6.2-2 | Integration | P0 | `started_at` can move earlier, with a timeline entry; moving it later is refused |
| TC-6.3-1 | Unit | P0 | Every status pair is allowed or refused as in the transitions table |
| TC-6.3-2 | Integration | P0 | A backward move without a reason is refused |
| TC-6.3-3 | Integration | P0 | Resolve sets `resolved_at`, fills `mitigated_at`, cancels pages |
| TC-6.3-4 | Integration | P0 | Reopen clears `resolved_at` and does not create a second postmortem |
| TC-6.4-1 | E2E | P0 | The IC assigns a Comms Lead, who is notified and shown in the header |
| TC-6.4-2 | Integration | P0 | Resolving a SEV1 without an IC is refused |
| TC-6.4-3 | Integration | P0 | A new IC replaces the old one; a Viewer cannot be assigned |
| TC-6.5-1 | Integration | P0 | Adding a team pages its current on-call user |
| TC-6.5-2 | Integration | P0 | Adding the same responder twice keeps one entry |
| TC-6.6-1 | Integration | P0 | SEV3 → SEV1 without a reason is refused; with one, it is logged and paging starts |
| TC-6.6-2 | Integration | P0 | A Responder who is not IC cannot change severity when an IC exists |
| TC-6.7-1 | Integration | P1 | A placeholder link is created; a `javascript:` link is refused |
| TC-6.8-1 | E2E | P0 | Filters and search combine correctly and persist in the URL |
| TC-6.9-1 | Integration | P2 | Merging moves alerts to the primary and excludes the duplicate from metrics |
| TC-6.N-1 | Integration | P0 | Two edits from the same version: the second gets 409 and nothing is lost |
