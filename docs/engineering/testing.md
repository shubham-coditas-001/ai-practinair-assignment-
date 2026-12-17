# Testing guide

Module test cases live in `docs/modules/*/test-cases.md`. This guide covers how they are run.

## 1. Levels
| Level | Tool | Covers |
|---|---|---|
| **Unit** | Vitest | Pure logic: triage rules, rotations, transitions, metric formulas, templates |
| **Integration** | Vitest + real PostgreSQL | Services, constraints, transactions, jobs, route handlers |
| **E2E** | Playwright | User journeys, RBAC in the UI, accessibility (axe) |
| **Load** | k6 | Webhook p95 < 300 ms, dashboards with 10k incidents |
| **Manual** | Checklist | Visual quality, real email rendering, game day |

Never mock Postgres: dedup, locking and correlation depend on its real behaviour. Mock only external systems (SMTP, Claude API, health URLs).

## 2. Case IDs and format
`TC-<requirement>-<n>`: `TC-4.4-1` is the first case for FR-4.4. Cross-cutting cases use `TC-<module>.N-<n>`. The automated test's name starts with the ID, so `pnpm test -t TC-4.4` runs one requirement's cases. Each P0 requirement needs at least one case; permissions and failure paths count as much as the happy path.

## 3. Determinism
- Inject the clock. Never `sleep` to wait for an escalation; advance time and run the job handler.
- Each integration test starts from a clean database and builds data with factories. Do not depend on demo seed data, except in the acceptance test.
- E2E waits on visible state, not fixed delays. A flaky test is a bug: fix it or remove it with a logged reason.

## 4. Risk areas that need the most depth
1. Concurrent identical alerts: one alert row, one incident, one page.
2. Ack racing with escalation: ack wins, no further pages.
3. Worker restart mid-escalation: nothing lost, nothing doubled.
4. Permission checks on every mutation, called directly and not just through the UI.
5. Daylight-saving changes in rotations and due dates.

## 5. Acceptance test
`tests/e2e/acceptance.spec.ts` automates PRD §11.2.

| Step | Scenario | Cases |
|---|---|---|
| 1 | Critical alert auto-creates a SEV1 | TC-4.1-1, TC-4.6-1, TC-6.1-3 |
| 2 | Repeat alert is deduplicated | TC-4.4-1 |
| 3 | Dependent service alert correlates | TC-4.5-2 |
| 4 | Page by in-app and email, then escalate | TC-5.1-1, TC-5.2-1, TC-3.4-1 |
| 5 | Ack, then assign roles | TC-5.4-1, TC-6.4-1 |
| 6 | War room complete and live | TC-7.1-1, TC-7.2-1, TC-7.4-1, TC-7.6-1 |
| 7 | Tasks and decision on the timeline | TC-8.1-1, TC-8.2-1, TC-8.3-1 |
| 8 | Update from template, delivery, reminder | TC-9.2-1, TC-9.4-1, TC-9.3-1 |
| 9 | Resolve creates the postmortem | TC-11.1-1, TC-11.3-1, TC-8.4-1 |
| 10 | Metrics shown | TC-12.1-1, TC-12.2-1 |
| 11 | Viewer blocked, bad key is 401 | TC-1.2-1, TC-4.1-2 |

## 6. Quality gates (CI blocks merge)
- Lint, format, type-check, unit, integration and e2e pass.
- Coverage ≥ 70% for `src/server/**`.
- No serious or critical axe violations on main screens.
- Every P0 case for a finished module is automated.

## 7. Bugs
Reproduce with a failing test first. Critical: pages not sent, data loss, permission bypass, incident cannot be declared. Zero critical bugs at release.
