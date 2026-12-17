# MOD-07 Situation awareness — spec

**Implements:** FR-7 · **Milestone:** M3 (page shell, home), M4 (live) · **Depends on:** MOD-02, 04, 06, 08, 09, 10 · **Data:** read-only

## Purpose
Answer "what is broken, who is on it, what changed?" in ten seconds.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-7.1 | P0 | The incident page shows severity, status, timer, roles, services, alerts, tasks, updates and timeline |
| FR-7.2 | P0 (D-01) | Deploys of affected services from 24 h before `started_at` until now are shown as possible causes |
| FR-7.3 | P1 | Upstream and downstream services are shown with their health |
| FR-7.4 | P0 | Runbook links of affected services are shown; a missing one is stated |
| FR-7.5 | P1 | Up to 5 similar past incidents are listed |
| FR-7.6 | P0 | Changes appear within 5 s without refresh |
| FR-7.7 | P0 | Home shows active incidents, open alerts and who is on call |

## Rules
- The deploy window is anchored to `started_at`, so it stays correct when the page is opened days later.
- Deploys in the last hour before `started_at` are marked "shortly before start". The UI says **possible** cause: timing is not proof.
- The timer counts from `started_at` and stops at `resolved_at`.
- Similarity: resolved incidents only; shared service first, then Postgres trigram similarity on title and description. Show the resolution summary and postmortem link.
- The page loads with one aggregated query set; sections fail independently.

## Live updates
Transport is described in `architecture.md` §7. On a hint, the client refetches only the section affected. On reconnect it refetches everything. The stream checks access when opened and closes when the session ends.

## Interfaces
- `getIncidentOverview(id)`, `getPossibleCauses(id)`, `getSimilarIncidents(id)`, `getHomeOverview(userId)`
- `GET /api/stream/incidents/:id`

## Non-functional
Page load < 2 s; home < 3 s with 10k incidents.
