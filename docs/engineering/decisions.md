# Decision log

Settles what the PRD leaves open or states inconsistently. Takes precedence over `requirement.md`.
Append new entries; never renumber. To reverse one, add a new entry and mark the old one superseded.

**Status:** `Accepted` follows from the PRD or the user's instruction. `Proposed` is our assumption: build to it, but the product owner should confirm.

## Product behaviour

| ID | Question | Decision | Status |
|---|---|---|---|
| D-01 | Service dependencies (FR-2.3), deploy webhook (FR-4.8) and deploy display (FR-7.2) are P1, but MVP acceptance steps 3 and 6 need them. | Treat all three as **P0**. | Proposed |
| D-02 | SEV1/2 require an IC (FR-6.4), but an auto-declared SEV1 starts with nobody on it. | The incident opens with IC **unassigned** and a prominent warning. The first person to acknowledge becomes IC if the role is empty. Manual SEV1/2 declaration defaults IC to the declarer. Resolve is blocked without an IC. | Proposed |
| D-03 | `started_at` is the first alert time, so "time to detect" would always be about zero. | `started_at` defaults to the first alert's `occurred_at`; `detected_at` is when we received it. The IC may move `started_at` **earlier** once the true failure time is known; this is logged on the timeline. | Proposed |
| D-04 | Metric start points vary between documents. | TTD = `started_at → detected_at`. TTA = first page sent → first ack. TTM = `declared_at → mitigated_at`. TTR = `declared_at → resolved_at` (as in `02_detection_and_success_criteria.md` B2). | Proposed |
| D-05 | Triage table (PRD 5.1) has no row for `warning` on a critical-tier service. | Rules run top to bottom, first match wins. Anything unmatched falls to "alert only, notify in-app, no page". | Proposed |
| D-06 | Correlation: which direction, how deep, and 15 minutes from what? | One dependency hop in either direction. The window slides: 15 minutes from the latest alert linked to the open incident, or from `declared_at` if it has none. If several match, prefer same service, then most recently active. | Proposed |
| D-07 | A correlated alert may be worse than its incident. | It still attaches and does not page again, but if triage would give a higher severity the IC is notified with a suggested upgrade. If there is no IC, the on-call user is paged. | Proposed |
| D-08 | Any logged-in user can report an issue (FR-4.10), yet Viewers cannot modify incidents. | A report creates an **alert** with `source=manual` and goes through normal triage. Only Responders and Admins declare incidents. | Proposed |
| D-09 | Allowed status moves are not defined beyond the forward flow. | Forward moves may skip steps. Backward moves and reopening a Resolved incident need a reason and IC or Admin permission. `mitigated_at` is an independent timestamp, filled on resolve if still empty. | Proposed |
| D-10 | What happens when the last escalation level does not answer? | Re-page the last level at its timeout, up to 3 times, then notify all Admins and record "escalation exhausted" on the timeline. | Proposed |
| D-11 | Email ack is a link (GET), but the endpoint is `POST /pages/:id/ack`. Mail scanners open links automatically and would ack falsely. | The link opens `/ack/[token]`, a confirmation page that needs no login; its button sends the POST. Tokens are signed, bound to one page, and expire after 24 h. | Accepted |
| D-12 | "5 working days" for postmortems. | Monday to Friday in the IC's timezone, due at end of day. Public holidays ignored in MVP. | Proposed |
| D-13 | Who can read incidents? | Every logged-in user. Restricted incidents are out of scope. | Proposed |

## Technology

| ID | Question | Decision | Status |
|---|---|---|---|
| D-20 | Prisma or Drizzle? | **Prisma**, the PRD's first choice. Raw SQL only for partial indexes, advisory locks and `NOTIFY`. | Proposed |
| D-21 | The PRD allows Vercel, but escalation needs an always-running worker and SSE needs long-lived `LISTEN` connections. | Deploy **containers** (`web` + `worker`) on an always-on host. Vercel is possible for `web` only, using the polling fallback. | Proposed |
| D-22 | Realtime transport | `NOTIFY` carries only `{incidentId, type}` (payload limit is 8 kB). Clients refetch on receipt and fall back to 5 s polling. | Accepted |
| D-23 | Tracing is not in the PRD. | Add **OpenTelemetry** with OTLP export so any backend works. Pino for structured logs. | Accepted |
| D-24 | Component library | **shadcn/ui** only. | Accepted |
| D-25 | Rate limiting without Redis | Fixed-window counters in Postgres, 600 requests/min per integration by default. Revisit if load tests miss the p95 target. | Proposed |
| D-26 | Repository layout | One Next.js project; the worker is a second entry point sharing `src/server`. No monorepo tooling. | Proposed |
