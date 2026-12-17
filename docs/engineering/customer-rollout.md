# Customer rollout

Shipping is not the finish line: the product succeeds when a team runs real incidents in it and recovers faster.

## 1. Before rollout
- [ ] Sponsor, admin and pilot team named
- [ ] **Baseline captured** from the last 3 months: MTTA, MTTR, incident count, postmortem completion. Without it the 30% MTTR goal cannot be proven.
- [ ] Monitoring tools, cloud, identity and data rules understood
- [ ] AI data processing explicitly accepted or declined
- [ ] Fallback process agreed for when IncidentHub is down

## 2. Phases (proposed)
| Phase | Scope | Move on when |
|---|---|---|
| Shadow | Alerts flow in; the existing tool still pages | Services mapped; noise ratio < 30% |
| Pilot | One team, real paging | 3+ incidents run end to end; MTTA < 5 min |
| Expand | Remaining teams, one by one | ≥ 90% of incidents handled in IncidentHub |
| Steady | Old process retired | Quarterly review in place |

## 3. Onboarding one team
1. Create the team, users and roles.
2. Add services with tier, customer-facing flag, runbook and dependencies.
3. Set the rotation and an escalation policy with at least two levels.
4. Create an integration key, connect one monitor, send a test alert.
5. Run a practice incident with the simulator on staging.

## 4. Training (30 minutes per role)
| Role | Must be able to |
|---|---|
| Responder | Ack, declare, add tasks and notes |
| Incident Commander | Assign roles, change severity, resolve |
| Comms Lead | Publish an update to the right audience |
| Viewer | Subscribe, report an issue |
| Admin | Manage users, schedules, keys and rules |

## 5. Proving value
Review monthly against PRD §11.1: MTTR and MTTA versus baseline, % auto-detected, noise ratio, update cadence, postmortem and follow-up completion. "Any update?" interruptions and satisfaction are not measurable in the product, so collect them with a short survey.

## 6. Feedback loop
Record feedback as problem, evidence and affected module. Decide, then update the PRD and spec. Log it in `conversation.txt`. Ask what the customer needs to achieve before building the feature they name.

## 7. Handover is complete when
- [ ] The customer's admin has onboarded a team without help
- [ ] Their operators have run the game day
- [ ] Support contact and hours are agreed
- [ ] Open issues and risks are written down with owners
