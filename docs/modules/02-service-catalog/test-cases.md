# MOD-02 Service catalog — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-2.1-1 | E2E | P0 | Admin creates a team with two members; both appear on the team page |
| TC-2.1-2 | Integration | P0 | Deleting a team that owns a service fails and names the service |
| TC-2.2-1 | E2E | P0 | Admin creates `payments-api` with all fields; the detail page shows them |
| TC-2.2-2 | Integration | P0 | Duplicate key, invalid key or `javascript:` runbook URL is rejected with a field error |
| TC-2.2-3 | Integration | P0 | Changing `key` after creation is refused |
| TC-2.2-4 | Integration | P0 | An archived service keeps its past incidents and disappears from pickers |
| TC-2.2-5 | Unit | P0 | Health: open SEV1 = outage, SEV2/3 = degraded, SEV4 or none = operational |
| TC-2.3-1 | Integration | P0 | With checkout → payments, each service returns the other as related |
| TC-2.3-2 | Integration | P0 | Self-dependency is refused; a cycle saves and lookups finish |
| TC-2.3-3 | Integration | P0 | With A → B → C, related services of A exclude C |
| TC-2.4-1 | Integration | P0 | Saving a service without an escalation policy fails |
