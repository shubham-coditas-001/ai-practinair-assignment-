# MOD-04 Alert ingestion — spec

**Implements:** FR-4 · **Milestone:** M2 · **Depends on:** MOD-02, MOD-06, MOD-10; starts paging through MOD-03 · **Data:** `integrations`, `alerts`, `deploy_events`, `triage_rules`, `rate_limits`

## Purpose
Turn noisy signals into few, correct incidents.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-4.1 | P0 | `POST /api/v1/alerts` accepts alerts with a valid `X-API-Key`; otherwise 401 |
| FR-4.2 | P0 | Payloads become `source, service_key, severity, title, description, fingerprint, occurred_at, raw_payload` |
| FR-4.3 | P1 | Alertmanager, Datadog, Grafana and Sentry payloads are accepted |
| FR-4.4 | P0 | An open alert with the same fingerprint raises `count` and `last_seen_at`; no new page |
| FR-4.5 | P0 | An alert on the same or a directly related service within 15 minutes joins the open incident (D-06) |
| FR-4.6 | P0 | The rules below decide the outcome |
| FR-4.7 | P0 | A `resolved` payload resolves the alert and cancels its unanswered pages |
| FR-4.8 | P0 (D-01) | `POST /api/v1/events/deploy` records service, version, author, time |
| FR-4.9 | P1 | The uptime checker raises an alert after failures and resolves it on recovery |
| FR-4.10 | P0 | Any signed-in user can report an issue (D-08) |
| FR-4.11 | P0 | The alert list filters by status, service, source and severity |

## Pipeline
`authenticate → rate limit → validate → normalise → dedup → correlate → triage → act`. Everything from dedup onward is one transaction (`architecture.md` §3).

### Normalisation
- Severity is `critical`, `high`, `warning` or `info`. Each adapter maps its tool's values; unknown ones become `warning` and are logged.
- Without a fingerprint, use `sha256(service_key + title)`.
- `occurred_at` defaults to now. More than 5 minutes in the future is treated as clock error and replaced with now.
- If the integration is bound to a service, that service is used and a conflicting `service_key` is rejected.

### Dedup
Scope is service plus fingerprint, among alerts not resolved. Severity may rise on a repeat but not fall; a rise runs triage again. After resolution, the same fingerprint creates a new alert.

### Triage (first match wins)
| # | Condition | Outcome |
|---|---|---|
| 1 | critical AND tier critical AND customer-facing | Declare SEV1, page on-call |
| 2 | critical, OR (high AND tier critical) | Page on-call, suggest SEV2 |
| 3 | high or warning AND tier not critical | In-app notice, suggest SEV3 |
| 4 | info | Store only |
| 5 | anything else (D-05) | In-app notice |

`info` alerts are never correlated. A correlated alert skips 1–3 and follows D-07. Admin editing of rules is P1.

### Resolution
Resolving every linked alert does **not** resolve the incident; it tells the IC. A `resolved` payload with no open alert returns 202 and does nothing.

## API
`202 { "alert_id", "incident_id": null | "...", "deduplicated": false }`. Errors: 401, 413 over 256 kB, 422, 429. Alertmanager sends arrays; each item is processed separately and the response lists results.

Uptime checker: default every 60 s, 5 s timeout, alert after 3 consecutive failures. Subject to the SSRF rules in `security.md`.

## Non-functional
Webhook p95 < 300 ms at 50 requests/s. Retrying a request is safe.
