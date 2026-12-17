# IncidentHub

An incident management command centre: one source of truth from the first failure signal to the last postmortem follow-up.

> **Status:** documentation and planning complete; application code not started. Next step: milestone M1 in the [delivery plan](docs/engineering/delivery-plan.md).

**Stack:** Next.js 15 (TypeScript) · PostgreSQL 16 · Prisma · Auth.js · Tailwind + shadcn/ui · pg-boss · OpenTelemetry · Docker Compose

## Start here
1. [AGENTS.md](AGENTS.md) — working rules, including the mandatory `conversation.txt` log
2. [requirement.md](requirement.md) — product requirements (PRD)
3. [Decision log](docs/engineering/decisions.md) — how PRD gaps and contradictions were settled

After cloning, enable the commit hook: `git config core.hooksPath .githooks`

## Modules
Module numbers match PRD numbers: `MOD-04` implements `FR-4`. Each folder holds `spec.md` (what to build), `test-cases.md` (how it is proven) and `design.md` (UI, inheriting the parent guide).

| Module | Covers | Milestone | Status |
|---|---|---|---|
| [MOD-01 Auth & users](docs/modules/01-auth-users/spec.md) | Sign-in, system roles, user admin | M1 | Not started |
| [MOD-02 Service catalog](docs/modules/02-service-catalog/spec.md) | Teams, services, dependencies | M1 | Not started |
| [MOD-03 On-call & escalation](docs/modules/03-oncall-escalation/spec.md) | Schedules, policies, paging chain | M3 | Not started |
| [MOD-04 Alert ingestion](docs/modules/04-alert-ingestion/spec.md) | Webhooks, dedup, correlation, triage | M2 | Not started |
| [MOD-05 Notifications](docs/modules/05-notifications/spec.md) | In-app, email, ack links, providers | M3 | Not started |
| [MOD-06 Incident management](docs/modules/06-incident-management/spec.md) | Declare, severity, status, roles | M3 | Not started |
| [MOD-07 Situation awareness](docs/modules/07-situation-awareness/spec.md) | War room, live updates, home | M3–M4 | Not started |
| [MOD-08 Tasks & decisions](docs/modules/08-tasks-decisions/spec.md) | Tasks, decision log, follow-ups | M4 | Not started |
| [MOD-09 Communication hub](docs/modules/09-communication-hub/spec.md) | Updates, reminders, status page | M4–M5 | Not started |
| [MOD-10 Timeline](docs/modules/10-timeline/spec.md) | Automatic append-only history | M2–M4 | Not started |
| [MOD-11 Postmortem](docs/modules/11-postmortem/spec.md) | Auto-draft, review, publish | M5 | Not started |
| [MOD-12 Metrics](docs/modules/12-metrics/spec.md) | MTTD, MTTA, MTTR, trends | M5 | Not started |
| [MOD-13 AI assist](docs/modules/13-ai-assist/spec.md) | Summaries and drafts, feature-flagged | M6 | Not started |
| [MOD-14 Simulator & seed](docs/modules/14-simulator-seed/spec.md) | Demo data, sample alerts | M1–M2 | Not started |
| [MOD-15 Audit](docs/modules/15-audit/spec.md) | Admin action log | M1 | Not started |

## Design
[Parent design guide](docs/design/DESIGN_GUIDE.md) — tokens, shadcn/ui components and shared patterns that every module inherits.

## End-to-end engineering guides
| Stage | Guide |
|---|---|
| Plan | [Delivery plan](docs/engineering/delivery-plan.md) |
| Design | [Architecture](docs/engineering/architecture.md) · [Decisions](docs/engineering/decisions.md) |
| Build | [Development](docs/engineering/development.md) |
| Secure | [Security](docs/engineering/security.md) |
| Verify | [Testing](docs/engineering/testing.md) |
| Ship | [Deployment & CI/CD](docs/engineering/deployment.md) |
| Observe | [Observability & tracing](docs/engineering/observability.md) |
| Operate | [Runbook](docs/engineering/runbook.md) |
| Hand over | [Customer rollout](docs/engineering/customer-rollout.md) |

## Background
[Problem analysis](01_problem_analysis.md) · [Detection & success criteria](02_detection_and_success_criteria.md) · [Conversation log](conversation.txt)
