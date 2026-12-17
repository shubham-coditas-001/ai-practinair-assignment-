# MOD-14 Simulator & seed — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-14.1-1 | E2E | P0 | "Payments outage" creates a SEV1 that links the deploy as a possible cause |
| TC-14.1-2 | E2E | P0 | "Cascade" puts both alerts on one incident |
| TC-14.1-3 | Integration | P0 | The simulator goes through the webhook: a revoked key makes it fail with 401 |
| TC-14.1-4 | Integration | P0 | Responders and Viewers are refused; with the flag off, Admins get 404 |
| TC-14.2-1 | Integration | P0 | On an empty database, the seed creates all listed data and every seeded role can sign in |
| TC-14.2-2 | Integration | P0 | Running the seed twice creates no duplicates |
| TC-14.2-3 | Integration | P0 | The seed refuses to run in production mode without the override |
| TC-14.2-4 | Integration | P0 | Every seeded team has someone on call now |
