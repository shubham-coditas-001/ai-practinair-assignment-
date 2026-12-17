# Architecture

Extends PRD §7–9.

## 1. Runtime
```
 Monitoring tools ──webhook──►┌─────────────┐        ┌──────────────┐
 Browser ──UI / actions / SSE─►│  web        │        │  worker      │
 Email ack link ─────────────►│  Next.js    │        │  Node+pg-boss│
                              └──────┬──────┘        └──────┬───────┘
                                     │ data, enqueue, LISTEN│ jobs, NOTIFY
                                     ▼                      ▼
                              ┌────────────── PostgreSQL 16 ─────────┐
                              └──────────────────────────────────────┘
 worker ──► SMTP/Resend, simulated SMS/Slack, health URLs
 web ─────► Claude API (only when AI_ENABLED)
 web + worker ──OTLP──► OpenTelemetry collector
```
`web` is stateless and scales horizontally. `worker` can also run more than one instance, because pg-boss locks each job and every handler is idempotent.

## 2. Source layout (created in M1)
```
src/
  app/
    (auth)/login/            public
    (app)/                   signed-in shell: home, alerts, incidents, services, ...
    status/  ack/[token]/    public
    api/v1/…  api/stream/…  api/health/
  server/<module>/           business logic: service.ts, schema.ts (Zod), permissions.ts
  worker/                    entry point and job handlers
  components/ui/             shadcn/ui, generated
  components/<module>/       module components
  lib/                       db, auth, logger, telemetry, time
prisma/                      schema, migrations, seed
tests/e2e/                   Playwright
```
Unit and integration tests sit beside the code as `*.test.ts`.

Rules: `app/` and `worker/` call `server/`; `server/` never imports from `app/`. Modules call each other only through `service.ts`.

## 3. Critical flow: alert to page
1. `POST /api/v1/alerts`: check key, rate limit, validate, normalise.
2. One transaction: upsert alert (dedup) → correlate → triage → maybe declare → write timeline → create page row → enqueue jobs → `NOTIFY`.
3. Return `202`. Nothing external is called in the request.
4. The worker sends the notification and schedules the escalation check.

**Why one transaction:** a crash can never leave an incident without a page, or a page without a job. Use pg-boss's custom `db` option so `send` joins the Prisma transaction.

**Concurrency**
- Dedup: partial unique index on `(service_id, fingerprint) WHERE status <> 'resolved'` with `ON CONFLICT DO UPDATE`.
- Correlate and declare: a transaction-level advisory lock, so two simultaneous alerts cannot create two incidents.
- Incident number: a Postgres sequence. Gaps are acceptable.

## 4. Data model additions
The PRD §8 tables stand. The requirements also need:

| Addition | Needed by |
|---|---|
| `triage_rules`: position, conditions (jsonb), outcome, enabled | FR-4.6, admin-configurable |
| `update_templates`: status, audience, body | FR-9.2 |
| `notification_preferences`: user_id, event_type, channel, enabled | FR-1.4 |
| `notification_deliveries`: notification_id, channel, status, attempts, error | FR-5.2 retries and debugging |
| `postmortem_comments`: postmortem_id, section, author_id, body, resolved_at | FR-11.5 |
| `timeline_event_revisions`: event_id, previous payload, edited_by, edited_at | FR-10.4 |
| `ai_generations`: kind, incident_id, model, tokens, status, created_by | FR-13 cost and traceability |
| `rate_limits`: key, window_start, count | NFR security, D-25 |
| `incidents`: `detection_source` (auto / human / customer), `deleted_at`, `next_update_due_at` | KPI "% auto-detected", soft delete, FR-9.3 |
| `incidents.root_cause_category` | KPI "repeat incidents" |

**Conventions:** UUID keys, `timestamptz` everywhere, `created_at`/`updated_at` on every table, indexes on foreign keys, `status` and `created_at`. Migrations are forward-only and backward compatible (add → backfill → switch → remove in a later release).

## 5. API conventions
- JSON, ISO-8601 UTC, `snake_case` on external `/api/v1` endpoints.
- Errors: `{ "error": { "code": "invalid_payload", "message": "...", "details": [] } }`.
- Codes: 401 no or bad credentials, 403 not permitted, 404, 409 illegal state change, 422 invalid payload, 429 with `Retry-After`.
- Lists: cursor pagination, `?limit=50&cursor=…`.
- Every response carries `X-Request-Id`, equal to the trace ID.

## 6. Background jobs
| Job | Trigger | Idempotency |
|---|---|---|
| `notification.deliver` | Enqueued with the notification | Skips deliveries already sent |
| `page.escalate` | Delayed by the level timeout | Re-reads the page; exits if acked or already escalated |
| `page.sweep` | Every minute | Catches overdue pages whose job was lost |
| `update.reminder` | Every minute | One reminder per missed due time |
| `uptime.check` | Worker interval loop, since cron granularity is 1 minute | Reuses the alert fingerprint |
| `worker.heartbeat` | Every 30 s | Upserts one row per instance |

## 7. Realtime
`/api/stream/incidents/:id` checks the session, then streams change hints. Each `web` instance holds **one** shared `LISTEN` connection and fans out in memory. That connection must bypass any transaction-mode pooler. Send a heartbeat comment every 20 s; clients reconnect, refetch, and fall back to 5 s polling.
