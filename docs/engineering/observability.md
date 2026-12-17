# Observability and tracing

An incident tool must be more reliable than what it watches. The main question is always: **did the page reach a human?**

## 1. Stack
| Signal | Tool |
|---|---|
| Traces, metrics | OpenTelemetry SDK, OTLP export |
| Logs | Pino JSON to stdout, carrying `trace_id` and `span_id` |
| Local backend | `grafana/otel-lgtm` container (Grafana, Tempo, Loki, Prometheus) |
| Production backend | Any OTLP-compatible service; open until the host is chosen |

`web` starts telemetry in `instrumentation.ts`; `worker` starts it before other imports. Both set `service.name` (`incidenthub-web`, `incidenthub-worker`), version and environment.

## 2. Tracing
One trace follows a signal from webhook to delivered email:
```
POST /api/v1/alerts
 ├─ alert.normalize
 ├─ alert.dedup          alert.deduplicated
 ├─ alert.correlate      incident.id
 ├─ alert.triage         triage.rule, triage.outcome
 ├─ incident.declare     incident.severity
 └─ job.enqueue
      └─ notification.deliver   (worker)  channel, delivery.status
      └─ page.escalate          (worker)  page.level
```
- pg-boss does not carry context. Put `traceparent` in each job's payload. Use it as the **parent** for immediate jobs, and as a **link** for delayed ones such as escalation, so traces do not stay open for minutes.
- Span names are `module.operation`. Attributes are IDs and enums, never personal data.
- Sampling: keep all errors and all alert, page and escalation traces; sample the rest at 10% in production. This needs tail sampling in the collector.

## 3. Logging
Levels: `error` needs attention, `warn` is degraded but handled, `info` is a business event, `debug` is local only.
Required fields: `time`, `level`, `msg`, `service`, `trace_id`, plus `incident_id`, `alert_id`, `page_id`, `user_id` where known.

**Never log** passwords, API keys, ack tokens, cookies, email bodies, raw alert payloads, or AI prompts and output. Configure Pino redaction and test it.

## 4. Metrics
| Metric | Type | Labels |
|---|---|---|
| `alerts_ingested_total` | counter | source, severity, outcome |
| `alert_ingest_duration_seconds` | histogram | status |
| `pages_sent_total`, `pages_acked_total`, `pages_escalated_total` | counter | level |
| `page_delivery_latency_seconds` | histogram | channel |
| `notification_failures_total` | counter | channel |
| `job_queue_depth`, `job_oldest_age_seconds` | gauge | queue |
| `worker_heartbeat_age_seconds` | gauge | none |
| `sse_connections` | gauge | none |
| `ai_requests_total`, `ai_tokens_total` | counter | kind, status |

Do not use incident or user IDs as labels: cardinality grows without limit. System metrics here are separate from the product's MTTR-style metrics (MOD-12).

## 5. Objectives and alerts
| Objective (proposed) | Alert when |
|---|---|
| Ingest available 99.9%; p95 < 300 ms | 5xx > 1% or p95 > 300 ms for 5 min |
| 99% of pages delivered to the provider within 30 s | Oldest delivery job > 60 s |
| Every unacknowledged page escalates on time | Any page overdue by > 2 min |
| Worker alive | Heartbeat older than 90 s |
| Live updates within 5 s | Median notify-to-client lag > 5 s |

**IncidentHub's own alerts must not depend on IncidentHub.** Send them through the monitoring platform. The worker also pings an external dead-man's switch (`HEARTBEAT_URL`), which raises the alarm if the pings stop.

## 6. Health endpoint
`GET /api/health` returns 200 with `{status, db, worker, version}`. It returns 503 if the database is unreachable. A stale worker reports `"worker":"stale"` with 200, so the platform does not restart a healthy `web`.

## 7. Dashboards
1. **Paging path:** ingest rate, pages sent/acked/escalated, delivery latency, failures.
2. **Platform:** request rate, errors, latency, DB connections, queue depth, heartbeat.
