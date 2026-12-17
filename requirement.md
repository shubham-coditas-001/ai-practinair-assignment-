# IncidentHub — Product Requirements Document (PRD)

| Item | Value |
|------|-------|
| Product | IncidentHub — Incident Management Command Center |
| Version | 1.0 (MVP) |
| Date | 2026-12-17 |
| Tech stack | Next.js (App Router, TypeScript) + PostgreSQL |
| Related docs | `01_problem_analysis.md`, `02_detection_and_success_criteria.md` |

---

## 1. Problem Statement
When a production system goes down, engineering teams need to **coordinate people, understand what's broken, communicate updates, track actions, and document what happened**. Today this is done manually across disconnected tools (alerting, chat, docs, tickets, status pages), causing slow detection and response, confused ownership, interrupted responders, lost actions and poor postmortems.

## 2. Goal
Provide a **single source of truth** for the full incident lifecycle — from the first failure signal to the postmortem follow-up — with automation to reduce manual work under stress.

```
Signal → Ingest → Dedup → Correlate → Triage → Page/Ack → Declare → Mobilize
       → Diagnose → Mitigate → Resolve → Postmortem → Follow-up
```

## 3. Personas & Roles

| Role | Description | Key permissions |
|------|-------------|-----------------|
| **Admin** | Configures services, teams, schedules, integrations | Everything |
| **Responder (Engineer)** | On-call / participating engineer | Ack alerts, declare, update incident, manage tasks |
| **Incident Commander (IC)** | Incident-level role, leads response | Assign roles, change severity/status, resolve |
| **Comms Lead** | Incident-level role | Draft/publish status updates |
| **Scribe** | Incident-level role | Add timeline notes, decisions |
| **Stakeholder (Viewer)** | Leadership, support | Read-only, subscribe to updates |

> IC / Comms Lead / Scribe are **per-incident roles** assigned to users; Admin/Responder/Viewer are **system roles**.

## 4. Scope

### In scope (MVP)
1. Authentication & user/team management
2. Service catalog
3. On-call schedules & escalation (simplified)
4. Alert ingestion (webhook) with dedup, correlation and triage rules
5. Notifications (in-app + email; SMS/Slack simulated)
6. Incident declaration, severity, status, roles
7. Incident dashboard (affected services, alerts, deploys)
8. Action/task tracker and decision log
9. Status updates with templates + stakeholder subscriptions + public status page
10. Automatic timeline
11. Postmortem (auto-draft, edit, review, follow-ups)
12. Metrics & analytics (MTTD, MTTA, MTTR, etc.)
13. AI assist (summary, update draft, postmortem draft) — feature-flagged
14. Alert simulator for demo

### Out of scope (later)
Real SMS/phone calls, native Slack app, deep Jira/PagerDuty sync, mobile app, multi-tenant billing, dependency graph auto-discovery.

---

## 5. Functional Requirements

Priority: **P0** = must for MVP, **P1** = should, **P2** = nice to have.

### FR-1 Authentication & Users
| ID | Requirement | P |
|----|-------------|---|
| FR-1.1 | Users sign in with email/password (NextAuth/Auth.js credentials); passwords hashed (bcrypt) | P0 |
| FR-1.2 | System roles: Admin, Responder, Viewer; route & API access enforced by role | P0 |
| FR-1.3 | Admin can create/edit/deactivate users and assign them to teams | P0 |
| FR-1.4 | User profile: name, email, phone, timezone, notification preferences | P1 |
| FR-1.5 | SSO (Google/GitHub OAuth) | P2 |

### FR-2 Teams & Service Catalog
| ID | Requirement | P |
|----|-------------|---|
| FR-2.1 | CRUD teams (name, members) | P0 |
| FR-2.2 | CRUD services: name, description, owner team, tier (critical/high/low), customer-facing flag, runbook URL | P0 |
| FR-2.3 | Service dependencies (service A depends on B) — used to show blast radius | P1 |
| FR-2.4 | Each service has an escalation policy | P0 |

### FR-3 On-call & Escalation
| ID | Requirement | P |
|----|-------------|---|
| FR-3.1 | Define on-call schedule per team (weekly rotation of users) | P0 |
| FR-3.2 | "Who is on call now" API/page | P0 |
| FR-3.3 | Escalation policy: ordered levels (L1 on-call → L2 secondary → L3 manager), each with timeout in minutes | P0 |
| FR-3.4 | Unacknowledged page escalates to next level after timeout (background job) | P0 |
| FR-3.5 | Schedule overrides (swap shift) | P1 |

### FR-4 Detection — Alert Ingestion
| ID | Requirement | P |
|----|-------------|---|
| FR-4.1 | Generic webhook `POST /api/v1/alerts` authenticated with per-integration API key | P0 |
| FR-4.2 | Normalize payload to: `source, service_key, severity, title, description, fingerprint, occurred_at, raw_payload` | P0 |
| FR-4.3 | Adapters for Prometheus Alertmanager, Datadog, Grafana, Sentry payload formats | P1 |
| FR-4.4 | **Dedup**: alert with same fingerprint while open → increment `count`, update `last_seen_at`, no new page | P0 |
| FR-4.5 | **Correlate**: new alert on same service (or dependent service) within 15-minute window attaches to existing open incident | P0 |
| FR-4.6 | **Triage rules** decide outcome (see 5.1) | P0 |
| FR-4.7 | Alert "resolved" payloads auto-resolve the alert | P0 |
| FR-4.8 | Deploy event webhook `POST /api/v1/events/deploy` (service, version, author, time) | P1 |
| FR-4.9 | Built-in uptime checker: ping configured health URLs every N seconds, raise alert on failure | P1 |
| FR-4.10 | Manual "Report an issue" form for humans (any logged-in user) | P0 |
| FR-4.11 | Alert list page with filters (status, service, source, severity) | P0 |

#### 5.1 Default triage rules
| Condition | Result |
|-----------|--------|
| severity=critical AND service tier=critical AND customer-facing | Auto-declare **SEV1**, page on-call immediately |
| severity=critical OR (high AND tier=critical) | Create **triggered alert**, page on-call to ack & decide (suggest SEV2) |
| severity=warning/high on non-critical tier | Alert only, notify in-app, no page (SEV3 suggested if declared) |
| severity=info | Store only |

Rules configurable by Admin (P1).

### FR-5 Notifications
| ID | Requirement | P |
|----|-------------|---|
| FR-5.1 | In-app notifications (bell icon, real-time via SSE/polling) | P0 |
| FR-5.2 | Email notifications (SMTP / Resend) for pages and updates | P0 |
| FR-5.3 | SMS/phone/Slack channels behind a provider interface; MVP uses console/log "simulated" provider | P1 |
| FR-5.4 | Page has Acknowledge / Escalate actions; ack via link in email | P0 |

### FR-6 Incident Declaration & Management
| ID | Requirement | P |
|----|-------------|---|
| FR-6.1 | Declare incident from: alert (one click), manual form, or auto (SEV1 rule). Target < 30 s | P0 |
| FR-6.2 | Incident fields: number (INC-123), title, description, severity (SEV1–SEV4), status, affected services, customer impact, started_at (= first alert time), detected_at, acknowledged_at, declared_at, mitigated_at, resolved_at | P0 |
| FR-6.3 | Status flow: `Investigating → Identified → Monitoring → Resolved` (+ `Mitigated` flag) | P0 |
| FR-6.4 | Assign incident roles: IC (required for SEV1/2), Comms Lead, Scribe, Responders | P0 |
| FR-6.5 | Add/remove responders; invite by user or by team (pages team on-call) | P0 |
| FR-6.6 | Change severity (logged with reason) | P0 |
| FR-6.7 | War-room link field (Slack channel / video URL) auto-generated placeholder | P1 |
| FR-6.8 | Incident list with filters (status, severity, service, date) and search | P0 |
| FR-6.9 | Merge duplicate incidents | P2 |

### FR-7 Situation Awareness (Incident Dashboard)
| ID | Requirement | P |
|----|-------------|---|
| FR-7.1 | Incident detail page: header (sev, status, duration timer, roles), affected services, linked alerts, tasks, updates, timeline | P0 |
| FR-7.2 | Show recent deploys (last 24 h) of affected services as "possible cause" | P1 |
| FR-7.3 | Show dependent/upstream services (blast radius) | P1 |
| FR-7.4 | Show runbook links of affected services | P0 |
| FR-7.5 | Similar past incidents (same service / text similarity) | P1 |
| FR-7.6 | Live updates of the page without refresh (SSE or 5-s polling) | P0 |
| FR-7.7 | Global "Active incidents" overview dashboard | P0 |

### FR-8 Action Tracker & Decision Log
| ID | Requirement | P |
|----|-------------|---|
| FR-8.1 | Create task in incident: title, owner, status (todo/in-progress/done), due time | P0 |
| FR-8.2 | Task changes appear in timeline | P0 |
| FR-8.3 | Decision log entries: decision, made by, rationale, time | P0 |
| FR-8.4 | Follow-up action items (post-incident) with owner, due date, link to external ticket | P0 |
| FR-8.5 | "My tasks" view across incidents | P1 |

### FR-9 Communication Hub
| ID | Requirement | P |
|----|-------------|---|
| FR-9.1 | Post status update with audience: internal / stakeholders / public | P0 |
| FR-9.2 | Templates per status (Investigating, Identified, Monitoring, Resolved) with placeholders `{{service}}`, `{{impact}}`, `{{next_update}}` | P0 |
| FR-9.3 | Update reminder: SEV1 every 30 min, SEV2 every 60 min — notify Comms Lead/IC if overdue | P0 |
| FR-9.4 | Stakeholders subscribe to incident or service → receive updates by email/in-app | P0 |
| FR-9.5 | Public status page `/status` showing service health & public updates (no login) | P1 |
| FR-9.6 | AI-drafted update from recent timeline (human must approve before publish) | P1 |

### FR-10 Timeline
| ID | Requirement | P |
|----|-------------|---|
| FR-10.1 | Every event auto-recorded: alerts, ack, declare, severity/status change, role change, tasks, updates, decisions, resolve | P0 |
| FR-10.2 | Manual timeline notes; "highlight" important entries | P0 |
| FR-10.3 | Timeline starts at first signal (first alert `occurred_at`) | P0 |
| FR-10.4 | Timeline is append-only (edits keep history) | P1 |
| FR-10.5 | Export timeline (Markdown) | P1 |

### FR-11 Postmortem
| ID | Requirement | P |
|----|-------------|---|
| FR-11.1 | On resolve of SEV1/SEV2, postmortem is auto-created with due date = +5 working days and owner = IC | P0 |
| FR-11.2 | Blameless template: Summary, Impact (duration, users, revenue), Timeline, Root cause, Contributing factors, What went well, What went wrong, Action items, Lessons learned | P0 |
| FR-11.3 | Auto-fill timeline, durations and metrics from incident data | P0 |
| FR-11.4 | AI-generated draft of summary/root-cause sections | P1 |
| FR-11.5 | Workflow: Draft → In review → Published; reviewers can comment | P1 |
| FR-11.6 | Postmortem action items tracked until done (FR-8.4) | P0 |
| FR-11.7 | Export as Markdown/PDF | P2 |

### FR-12 Metrics & Analytics
| ID | Requirement | P |
|----|-------------|---|
| FR-12.1 | Per-incident: time to detect, ack, mitigate, resolve | P0 |
| FR-12.2 | Dashboard: MTTD, MTTA, MTTR by period / severity / service / team | P0 |
| FR-12.3 | Incident count trend, top noisy services, alert noise ratio | P1 |
| FR-12.4 | Postmortem completion rate, follow-up completion rate, update cadence compliance | P1 |

### FR-13 AI Assist (feature-flag `AI_ENABLED`)
| ID | Requirement | P |
|----|-------------|---|
| FR-13.1 | "Summarize incident" — current situation from alerts + timeline | P1 |
| FR-13.2 | Draft status update per audience | P1 |
| FR-13.3 | Draft postmortem sections | P1 |
| FR-13.4 | All AI output is a draft; never auto-published; labelled "AI generated" | P0 (if AI on) |
| FR-13.5 | Provider via server-side API (Claude API); key in env, never exposed to client | P0 (if AI on) |

### FR-14 Demo / Simulator
| ID | Requirement | P |
|----|-------------|---|
| FR-14.1 | Admin page to fire sample alerts (e.g., "payments-api 5xx spike") and deploy events | P0 |
| FR-14.2 | Seed script with demo teams, users, services, schedules, past incidents | P0 |

### FR-15 Audit
| ID | Requirement | P |
|----|-------------|---|
| FR-15.1 | Audit log of admin actions (config changes, user changes) | P1 |

---

## 6. Non-Functional Requirements

| Category | Requirement |
|----------|-------------|
| **Performance** | Alert webhook p95 < 300 ms; page load < 2 s; dashboards < 3 s with 10k incidents |
| **Reliability** | Webhook ingestion idempotent (fingerprint); background jobs retried; escalation must fire even if UI is closed |
| **Real-time** | Incident page reflects changes within 5 s |
| **Security** | HTTPS; bcrypt passwords; RBAC on every API; API keys hashed in DB; input validation (Zod); OWASP top-10 (CSRF, XSS, SQLi via ORM); rate-limit webhook endpoints; secrets only in env |
| **Data** | All timestamps stored UTC (`timestamptz`); UI shows user timezone; soft-delete for incidents |
| **Usability** | Declare incident in ≤ 3 clicks; clear severity colors; works on mobile browser (responsive); dark mode |
| **Accessibility** | WCAG 2.1 AA basics (contrast, keyboard navigation, labels) |
| **Observability** | Structured logs; health endpoint `/api/health` |
| **Maintainability** | TypeScript strict; lint + format; unit & e2e tests; migrations versioned |
| **Scalability** | Stateless Next.js instances; Postgres indexes on foreign keys, status, created_at |

---

## 7. Tech Stack

| Layer | Choice |
|-------|--------|
| Framework | **Next.js 15** (App Router, React Server Components, Server Actions, Route Handlers), TypeScript |
| Database | **PostgreSQL 16** |
| ORM / migrations | Prisma (or Drizzle) |
| Auth | Auth.js (NextAuth v5), credentials provider, JWT session |
| UI | Tailwind CSS + shadcn/ui, lucide icons, Recharts for metrics |
| Validation | Zod (shared between forms and APIs) |
| Background jobs | **pg-boss** (Postgres-backed queue) worker process — escalations, update reminders, uptime checks |
| Real-time | Server-Sent Events (Route Handler) with Postgres `LISTEN/NOTIFY`; fallback polling |
| Email | Nodemailer (SMTP) / Resend; Mailpit in local dev |
| AI | Anthropic Claude API via server-side route (optional) |
| Testing | Vitest (unit), Playwright (e2e) |
| Dev / deploy | Docker Compose (app + worker + postgres + mailpit); deployable to Vercel/any Node host + managed Postgres |

### 7.1 High-level architecture
```
 Monitoring tools / humans
        │ webhook / UI
        ▼
 ┌──────────────── Next.js app ────────────────┐
 │ Route Handlers (/api/v1/*)  Server Actions  │
 │ Services: alert-ingest, triage, incident,   │
 │ notification, timeline, postmortem, metrics │
 └───────────┬──────────────────────┬──────────┘
             │ Prisma               │ enqueue jobs
             ▼                      ▼
       PostgreSQL  ◄────────  Worker (pg-boss):
   (data + queue + NOTIFY)    escalation, reminders,
                              uptime checks, emails
```

---

## 8. Data Model (core tables)

| Table | Key columns |
|-------|-------------|
| `users` | id, name, email, password_hash, role, phone, timezone, active |
| `teams` / `team_members` | id, name / team_id, user_id |
| `services` | id, name, key, description, team_id, tier, customer_facing, runbook_url, escalation_policy_id, health_url |
| `service_dependencies` | service_id, depends_on_id |
| `schedules` / `schedule_layers` / `schedule_overrides` | team_id, rotation users, start, shift length |
| `escalation_policies` / `escalation_levels` | policy_id, level, target (schedule/user), timeout_min |
| `integrations` | id, name, type, service_id, api_key_hash |
| `alerts` | id, integration_id, service_id, fingerprint, title, description, severity, status (triggered/acked/resolved), count, occurred_at, last_seen_at, incident_id, raw_payload (jsonb) |
| `deploy_events` | service_id, version, author, deployed_at |
| `incidents` | id, number, title, description, severity, status, customer_impact, started_at, detected_at, acknowledged_at, declared_at, mitigated_at, resolved_at, war_room_url, created_by |
| `incident_services` | incident_id, service_id |
| `incident_roles` | incident_id, user_id, role (IC/COMMS/SCRIBE/RESPONDER) |
| `pages` | id, alert_id/incident_id, user_id, level, status, sent_at, acked_at |
| `tasks` | id, incident_id, title, owner_id, status, due_at, is_follow_up, external_url |
| `decisions` | id, incident_id, decision, rationale, made_by, made_at |
| `status_updates` | id, incident_id, audience, status, body, author_id, ai_generated, published_at |
| `subscriptions` | user_id/email, incident_id or service_id |
| `timeline_events` | id, incident_id, type, actor_id, payload (jsonb), highlighted, occurred_at |
| `postmortems` | id, incident_id, owner_id, status, due_at, content (jsonb sections), published_at |
| `notifications` | id, user_id, type, payload, read_at |
| `audit_logs` | actor_id, action, entity, before/after, at |

---

## 9. Key API Endpoints (external)

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/v1/alerts` | Ingest alert (header `X-API-Key`) |
| POST | `/api/v1/events/deploy` | Ingest deploy event |
| GET | `/api/v1/incidents` | List incidents |
| GET | `/api/v1/incidents/:id` | Incident detail |
| POST | `/api/v1/pages/:id/ack` | Acknowledge page (signed token link) |
| GET | `/api/v1/oncall?team=` | Who is on call now |
| GET | `/api/stream/incidents/:id` | SSE live updates |
| GET | `/api/health` | Health check |

Internal UI mutations use Server Actions.

Example alert payload:
```json
{
  "service_key": "payments-api",
  "severity": "critical",
  "title": "5xx error rate > 10%",
  "description": "Error rate 14% for 5 minutes",
  "fingerprint": "payments-api-5xx",
  "occurred_at": "2026-12-17T10:02:00Z",
  "status": "firing"
}
```

## 10. Main Screens
1. Login
2. **Home / Active incidents dashboard** (active incidents, open alerts, who's on call)
3. Alerts list & alert detail
4. Declare incident modal / Report issue form
5. **Incident detail (war room)** – tabs: Overview, Timeline, Tasks & Decisions, Updates, Postmortem
6. Incidents list (history)
7. Postmortems list & editor
8. Services catalog & service detail
9. Teams, schedules, escalation policies
10. Metrics dashboard
11. Public status page `/status`
12. Admin: users, integrations (API keys), triage rules, simulator

---

## 11. Success Criteria

### 11.1 Business / product KPIs (post-launch)
| Metric | Target |
|--------|--------|
| **North star – MTTR (SEV1/2)** | 30% reduction vs. baseline within 3 months |
| MTTD (failure → first alert) | < 5 min |
| % incidents auto-detected (not by customers) | > 80% |
| Alert noise ratio | < 30% |
| MTTA (SEV1) | < 5 min |
| Time to assemble (declare → IC + responders) | < 10 min |
| Update cadence compliance | > 90% |
| "Any update?" interruptions | −50% |
| Tasks with owner | 100% |
| SEV1/2 postmortems within 5 working days | 100% |
| Follow-up actions closed on time | > 80% |
| Repeat incidents (same root cause) | Decrease quarter over quarter |
| Adoption: incidents managed in IncidentHub | ≥ 90% |
| Time to declare | < 30 s |
| Time to write postmortem | < 30 min |

### 11.2 MVP acceptance criteria (Definition of Done)
The MVP is accepted when the following end-to-end scenario passes as an automated Playwright test and in a live demo:

1. **Given** seeded data, **when** a critical alert for `payments-api` is POSTed to `/api/v1/alerts`, **then** an alert is stored and (per rules) a SEV1 incident is auto-created with `started_at` = alert time.
2. **When** the same alert is posted again, **then** alert `count` increments and no new incident/page is created (dedup).
3. **When** an alert on a dependent service arrives within 15 min, **then** it is attached to the same incident (correlation).
4. The on-call user of the owning team receives in-app + email page; **if** not acknowledged within the timeout, **then** level 2 is paged (escalation).
5. On-call acknowledges → `acknowledged_at` set; IC assigns Comms Lead and responders.
6. Incident page shows affected services, linked alerts, recent deploy, runbook, and updates live without refresh.
7. Tasks are created/assigned/completed and a decision is logged; all appear in the timeline.
8. Comms Lead publishes an update from a template; subscribed stakeholder receives it; overdue reminder fires if no update in the configured window.
9. Incident moved to Resolved → postmortem auto-created with timeline and durations pre-filled; follow-up items can be added and tracked.
10. Metrics dashboard shows MTTD, MTTA, MTTR for the incident.
11. Viewer role cannot modify incidents (RBAC test); webhook without valid API key returns 401.

### 11.3 Quality gates
- Unit test coverage ≥ 70% for service layer (ingest, triage, escalation, metrics).
- All P0 requirements implemented; zero open critical bugs.
- Lint/type-check pass; `docker compose up` brings up the full system with seed data.

## 12. Milestones (suggested)
| Phase | Deliverables |
|-------|-------------|
| M1 – Foundation | Next.js + Postgres + Prisma setup, auth, users/teams/services, seed |
| M2 – Detection | Alert webhook, dedup, correlation, triage, simulator |
| M3 – Response | On-call, escalation worker, notifications, declare & incident page, roles |
| M4 – Coordination | Tasks, decisions, timeline, status updates, subscriptions, live updates |
| M5 – Learn | Postmortem, follow-ups, metrics dashboard, public status page |
| M6 – AI & polish | AI assist, e2e tests, Docker Compose, docs |

## 13. Assumptions & Risks
- **Assumption:** monitoring tools can send webhooks; real paging providers are simulated in MVP.
- **Risk:** alert storms → mitigated by dedup/correlation + rate limiting.
- **Risk:** escalation relies on worker uptime → worker health check + retries.
- **Risk:** AI hallucination in postmortems → drafts only, human review required.
