# MOD-04 Alert ingestion — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-4.1-1 | Integration | P0 | A valid key and payload return 202 and store one alert |
| TC-4.1-2 | Integration | P0 | Missing, wrong or revoked key returns 401 and stores nothing |
| TC-4.1-3 | Integration | P0 | Over the rate limit returns 429 with `Retry-After` |
| TC-4.1-4 | Integration | P0 | A 300 kB body returns 413 |
| TC-4.2-1 | Integration | P0 | The PRD sample payload is stored with every field and the raw payload |
| TC-4.2-2 | Integration | P0 | An unknown service or missing title returns 422 naming the field |
| TC-4.2-3 | Unit | P0 | Missing fingerprint gives a stable hash; a far-future time becomes now |
| TC-4.3-1 | Unit | P1 | Recorded payloads from all four tools normalise to the expected alerts |
| TC-4.4-1 | Integration | P0 | The same alert twice: one row, `count` 2, newer `last_seen_at`, no new page or incident |
| TC-4.4-2 | Integration | P0 | 20 identical alerts at once: one row with `count` 20, one incident, one page |
| TC-4.4-3 | Integration | P0 | The same fingerprint after resolution creates a new alert |
| TC-4.4-4 | Integration | P0 | A repeat that rises from warning to critical runs triage again |
| TC-4.5-1 | Integration | P0 | A different alert on the same service within 15 min joins the incident and does not page |
| TC-4.5-2 | Integration | P0 | An alert on a directly dependent service within 15 min joins the incident |
| TC-4.5-3 | Integration | P0 | At 15:01 after the last linked alert, or on an unrelated service, it does not join |
| TC-4.5-4 | Integration | P0 | An alert never joins a resolved incident |
| TC-4.5-5 | Integration | P0 | Two critical alerts on related services at once create one incident |
| TC-4.5-6 | Integration | P0 | A SEV1-level alert joining a SEV3 incident notifies the IC with a suggested upgrade |
| TC-4.6-1 | Integration | P0 | Critical + critical tier + customer-facing declares SEV1 with `started_at` = `occurred_at` and pages on-call |
| TC-4.6-2 | Unit | P0 | Every severity × tier × customer-facing combination gives the outcome in the table |
| TC-4.6-3 | Integration | P0 | `info` is stored with no notification, page or incident |
| TC-4.7-1 | Integration | P0 | `resolved` resolves the alert, cancels its page and leaves the incident open |
| TC-4.7-2 | Integration | P0 | `resolved` for an unknown alert returns 202 and creates nothing |
| TC-4.8-1 | Integration | P0 | A deploy event is stored and appears on the service |
| TC-4.9-1 | Integration | P1 | Two failures do nothing, the third raises one alert, recovery resolves it |
| TC-4.9-2 | Unit | P1 | Health URLs resolving to private or metadata addresses are refused |
| TC-4.10-1 | E2E | P0 | A Viewer reports an issue; an alert with source "manual" appears and no incident is created directly |
| TC-4.11-1 | E2E | P0 | Combined filters narrow the list and survive a reload |
| TC-4.N-1 | Load | P0 | 50 requests/s for 5 minutes: p95 < 300 ms, no errors |
| TC-4.N-2 | Integration | P0 | A failure after the incident insert rolls everything back |
