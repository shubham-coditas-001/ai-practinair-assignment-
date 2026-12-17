# MOD-12 Metrics — spec

**Implements:** FR-12 · **Milestone:** M5 · **Depends on:** MOD-04, 06, 08, 09, 11 · **Data:** read-only

## Purpose
Show whether response is improving, with numbers people can trust.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-12.1 | P0 | Each incident shows time to detect, acknowledge, mitigate and resolve |
| FR-12.2 | P0 | The dashboard shows MTTD, MTTA and MTTR by period, severity, service and team |
| FR-12.3 | P1 | Incident trend, noisiest services and alert noise ratio |
| FR-12.4 | P1 | Postmortem completion, follow-up completion and update cadence compliance |

## Definitions
Single source for all formulas (D-04).

| Metric | Formula |
|---|---|
| TTD | `detected_at − started_at` |
| TTA | first page `sent_at` → first page `acked_at` |
| TTM | `mitigated_at − declared_at` |
| TTR | `resolved_at − declared_at` |
| MTTx | Mean of available values; the median is shown beside it |
| Noise ratio | Alerts never acked, never linked to an incident ÷ all alerts, excluding `info` |
| % auto-detected | Incidents with `detection_source=auto` ÷ all |
| Postmortem completion | SEV1/2 postmortems published by their due date ÷ those due in the period |
| Follow-up completion | Follow-ups done by their due date ÷ those due in the period |
| Cadence compliance | Intervals with an update ÷ intervals expected, SEV1/2 |
| Repeat incidents | Share with a service and root cause category seen in the previous 90 days |

## Rules
- Period is by `declared_at`, in the viewer's timezone. Default: last 30 days, compared with the 30 before.
- Missing values are left out, never counted as zero, and the sample size is shown: "MTTA 3m 12s (11 of 14 incidents)".
- With fewer than 3 incidents, show values but no trend.
- Unresolved, deleted and merged incidents are excluded from MTTR; unresolved ones still count in totals.
- An incident with two services counts once in totals and once under each service, so service rows may not add up. The UI says so.
- A reopened incident uses its final resolve time.
- MTTD is only as good as `started_at` (D-03). Show how many incidents had it corrected.
- Queries run live on indexes. Add a materialised view only if the 3 s target is missed.
- Metrics describe teams and services. No per-person rankings: they discourage honest reporting.

## Interfaces
- `getIncidentMetrics(id)`, `getDashboard({from, to, severity, serviceId, teamId})`
