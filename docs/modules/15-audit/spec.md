# MOD-15 Audit — spec

**Implements:** FR-15 · **Milestone:** M1 · **Depends on:** MOD-01 · **Data:** `audit_logs`

## Purpose
Answer "who changed this setting, and when?". The timeline covers incidents; the audit log covers configuration.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-15.1 | P1 | Admin changes to users and configuration are recorded and can be viewed |

## What is recorded
| Entity | Actions |
|---|---|
| User | create, update, role change, activate, deactivate, password set |
| Team, service, dependency | create, update, delete or archive |
| Schedule, override, escalation policy | create, update, delete |
| Integration | create, revoke |
| Triage rule, update template | create, update, reorder, delete |
| Incident | soft delete |

## Rules
- Each entry holds actor, action, entity type and ID, changed fields before and after, and time.
- It is written in the same transaction as the change, through one `withAudit()` helper.
- Passwords, hashes and API keys are never stored: "password changed", without values.
- Entries cannot be edited or deleted; the same trigger approach as the timeline.
- Only Admins can view it. No change means no entry.
- Retention is unlimited in MVP; agree on a period with each customer.

Although P1, the helper is built in M1. Adding it later would mean revisiting every admin action and losing early history.

## Interfaces
- `withAudit(ctx, {entity, action}, fn)`, `listAuditLogs(filters)`
