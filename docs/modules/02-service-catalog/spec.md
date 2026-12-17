# MOD-02 Service catalog — spec

**Implements:** FR-2 · **Milestone:** M1 · **Depends on:** MOD-01 · **Data:** `teams`, `team_members`, `services`, `service_dependencies`

## Purpose
The backbone: it turns an alert into an owner, an on-call person, a runbook and a blast radius.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-2.1 | P0 | Admin creates, edits and deletes teams and manages members |
| FR-2.2 | P0 | Admin manages services with name, key, description, owner team, tier (critical/high/low), customer-facing flag and runbook URL |
| FR-2.3 | P0 (D-01) | Admin declares "A depends on B"; both directions are visible |
| FR-2.4 | P0 | Every service has an escalation policy; saving without one fails |

## Rules
- `key` is lowercase letters, digits and hyphens, unique, and fixed after creation because monitors send it.
- A team that owns services or schedules cannot be deleted.
- Services with history are archived, not deleted. Alerts for an archived service get 422.
- No self-dependency or duplicates. Cycles are allowed: real systems have them, and lookups go one hop only.
- Runbook URLs must be `http(s)`.
- Health is derived, not set by hand: **outage** with an open SEV1, **degraded** with an open SEV2 or SEV3, otherwise **operational**. SEV4 does not affect it.

FR-2.4 depends on policies from MOD-03 (M3). M1 therefore creates the policy tables and seeds a default policy; MOD-03 adds the editor and the engine.

## Interfaces
- `getServiceByKey(key)`, `getRelatedServiceIds(id)` (one hop, both directions), `getServiceHealth(ids)`
- Actions: CRUD for teams and services, `setMembers`, `setDependencies`, `archiveService`
