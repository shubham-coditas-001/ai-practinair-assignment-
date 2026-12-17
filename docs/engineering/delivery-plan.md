# Delivery plan

The role of a Forward Deployed Engineer here is to own the outcome end to end: understand the problem, build, ship, operate and prove value. This plan sequences that work.

## 1. Stages and gates
| Stage | Output | Exit gate |
|---|---|---|
| Discover | Problem analysis, PRD | Done |
| Design | Module specs, design guide, decisions | `Proposed` decisions confirmed by the product owner |
| Build | Milestones M1–M6 | Module definition of done (AGENTS.md §5) |
| Verify | Test suites, acceptance scenario | PRD §11.2 passes automatically |
| Ship | Staging, then production | Release checklist in `deployment.md` |
| Observe & operate | Dashboards, alerts, runbook | A game-day drill has exercised the runbook |
| Hand over | Customer rollout | Baseline captured; team trained |

## 2. Build order
Follows PRD §12, with two adjustments: the timeline writer and the page/notification interfaces are needed earlier than the PRD's order suggests.

| Milestone | Build | Demo that proves it |
|---|---|---|
| **M1 Foundation** | Repo scaffold, CI, Docker Compose, logging/tracing skeleton; MOD-01, MOD-02, MOD-15; MOD-14 seed | Admin signs in, creates a service; Viewer is refused; a trace is visible |
| **M2 Detection** | MOD-04; MOD-10 event writer; core of MOD-06 (declare service, no UI); MOD-14 simulator | Simulated critical alert creates one SEV1; a repeat only raises `count` |
| **M3 Response** | MOD-03, MOD-05; MOD-06 UI; MOD-07 page shell and home | Page goes unanswered, level 2 is paged, ack by email link |
| **M4 Coordination** | MOD-08, MOD-09 updates/reminders/subscriptions; MOD-10 UI; MOD-07 live updates | Two browsers on one incident stay in step within 5 s |
| **M5 Learn** | MOD-11, MOD-12; MOD-09 public status page | Resolve produces a pre-filled postmortem and metrics |
| **M6 AI & polish** | MOD-13; remaining P1s; full acceptance test; load test; production release | PRD §11.2 scenario, live and automated |

## 3. Module dependencies
```
MOD-01 ─┬─► MOD-02 ─┬─► MOD-03 ─► MOD-05
        │           └─► MOD-04 ─┐
        └─► MOD-15              ▼
              MOD-10 ◄────── MOD-06 ─┬─► MOD-07
                                     ├─► MOD-08 ─┐
                                     ├─► MOD-09  ├─► MOD-11 ─► MOD-12
                                     └───────────┘
MOD-13 reads MOD-06, 08, 09, 10 and drafts into MOD-09 and MOD-11
MOD-14 drives the public webhooks of MOD-04
```

## 4. Working loop for one module
1. Read the three module documents; raise conflicts in `decisions.md`.
2. Write the P0 test cases as failing tests.
3. Add the migration, then the service layer, then entry points, then UI.
4. Add logs and spans; look at the trace for the main flow.
5. Meet the definition of done, update the README status, log in `conversation.txt`, commit.

## 5. Delivery risks
| Risk | Response |
|---|---|
| Escalation silently stops | Worker heartbeat, overdue-page sweep, external check (MOD-03, `observability.md`) |
| Scope creep from P1/P2 items | All P0 in a milestone pass before any P1 starts |
| Demo depends on real monitoring tools | The simulator uses the same public webhook |
| Wrong assumptions baked in | `Proposed` decisions reviewed before M2 |
