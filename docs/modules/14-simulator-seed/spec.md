# MOD-14 Simulator & seed — spec

**Implements:** FR-14 · **Milestone:** M1 (seed), M2 (simulator) · **Depends on:** MOD-01, 02, 04 · **Data:** writes demo data

## Purpose
Demonstrate, test and train without real monitoring tools.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-14.1 | P0 | An Admin page fires sample alerts and deploy events |
| FR-14.2 | P0 | A seed script creates teams, users, services, schedules and past incidents |

## Simulator rules
- It sends real HTTP requests to the **public webhooks** with a simulator integration key, so it tests the real path. It never inserts rows directly.
- Available only to Admins, and only when `SIMULATOR_ENABLED=true`; otherwise 404. Off in production, because it would page real people.

| Scenario | Sends | Expected result |
|---|---|---|
| Payments outage | Deploy, then critical 5xx on `payments-api` | SEV1, on-call paged |
| Repeat alert | The same alert 5 times | Count rises, nothing else |
| Cascade | Payments outage, then latency on `checkout-web` | Both alerts on one incident |
| Minor warning | Warning on `internal-reports` | In-app notice, no page |
| Recovery | `resolved` for the above | Alerts resolved, incident still open |

## Seed contents
| Data | Detail |
|---|---|
| Teams | Payments, Platform, Web |
| Users | 1 Admin, 6 Responders, 2 Viewers; fake names at `@example.com` |
| Services | `payments-api` (critical, customer-facing), `checkout-web` (critical, customer-facing, depends on `payments-api`), `auth-service` (critical), `search-api` (high), `internal-reports` (low) |
| On-call | Weekly rotation per team; policies with 3 levels |
| History | About 20 incidents over 90 days with timelines, postmortems and follow-ups, some overdue |

- Safe to run again: matches on natural keys and creates no duplicates.
- Dates are relative to now, so metrics are never empty. Random values use a fixed seed.
- Refuses to run when `NODE_ENV=production`, unless `ALLOW_DEMO_SEED=true` is set for a demo environment.
- The shared demo password comes from `SEED_PASSWORD`; it is not stored in the repository.
