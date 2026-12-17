# MOD-07 Situation awareness — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-7.1-1 | E2E | P0 | A seeded incident shows every section with correct data |
| TC-7.1-2 | E2E | P0 | The timer counts from `started_at` and stops when resolved |
| TC-7.1-3 | E2E | P0 | A Viewer sees the page without any change controls |
| TC-7.1-4 | E2E | P0 | One section failing shows an error there while the rest works |
| TC-7.2-1 | Integration | P0 | A deploy 2 h before start is listed; 25 h before, or on an unrelated service, is not |
| TC-7.2-2 | Integration | P0 | The same deploys are listed when an incident is viewed a week later |
| TC-7.3-1 | Integration | P1 | Upstream and downstream services appear with current health |
| TC-7.4-1 | E2E | P0 | Runbook links open in a new tab; a service without one says so |
| TC-7.5-1 | Integration | P1 | A past incident on the same service ranks above text-only matches; open ones are excluded |
| TC-7.6-1 | E2E | P0 | With two browsers open, a task added in one appears in the other within 5 s |
| TC-7.6-2 | E2E | P0 | With the stream blocked, polling still updates and the indicator says "Polling" |
| TC-7.6-3 | Integration | P0 | The stream returns 401 without a session |
| TC-7.6-4 | E2E | P0 | A remote update does not erase text being typed |
| TC-7.7-1 | E2E | P0 | Home lists active incidents by severity, then open alerts and on-call |
| TC-7.N-1 | Load | P0 | With 10k incidents, home loads in under 3 s and an incident in under 2 s |
