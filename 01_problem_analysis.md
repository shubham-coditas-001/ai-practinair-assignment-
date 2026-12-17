# Problem Analysis & Solution Discovery — Incident Management Product

## 1. Problem Statement
> When a production system goes down, engineering teams need to coordinate people, understand what's broken, communicate updates, track actions, and document what happened.

## 2. Breaking Down the Problem (5 core jobs-to-be-done)

| # | Need | Today's pain (typical) | Consequence |
|---|------|------------------------|-------------|
| 1 | **Coordinate people** | Ad-hoc Slack pings, unclear who's on-call, no defined roles | Slow response, duplicated effort, "too many cooks" |
| 2 | **Understand what's broken** | Signals scattered across monitoring, logs, deploys, dashboards | Long time-to-diagnose (MTTD/MTTR) |
| 3 | **Communicate updates** | Stakeholders/customers keep asking "any update?"; manual status pages | Responders interrupted, inconsistent messaging, trust loss |
| 4 | **Track actions** | Tasks lost in chat scroll; no owner/status | Dropped work, repeated actions, unclear progress |
| 5 | **Document what happened** | Postmortem written days later from memory | Inaccurate timeline, lessons lost, repeat incidents |

**Root cause:** the incident lifecycle is spread across many disconnected tools (alerting, chat, docs, ticketing, status page) with no single source of truth, and everything is done by hand under stress.

## 3. Users / Personas
- **On-call Engineer (Responder)** – needs fast context and clear tasks.
- **Incident Commander (IC)** – needs an overview, role assignment, decision log.
- **Communications Lead** – needs ready-to-send updates for internal/external audiences.
- **Stakeholders / Leadership / Support** – need status without interrupting responders.
- **Engineering Manager / SRE Lead** – needs postmortems, trends, follow-up tracking.

## 4. Incident Lifecycle the Product Must Cover
```
Detect → Declare → Mobilize → Diagnose → Mitigate → Resolve → Review (Postmortem) → Follow-up
```

## 5. Proposed Solution: "IncidentHub" — a unified incident command center

One place where an incident is declared, and everything (people, signals, comms, tasks, timeline) is automatically attached to it.

### Core modules (mapped to the 5 needs)
1. **Declare & Mobilize (Coordinate people)**
   - One-click/one-command declare (web, Slack `/incident`, or auto from alert).
   - Severity levels (SEV1–SEV4) driving automatic escalation.
   - On-call schedule integration; auto-page the right team.
   - Role assignment: Incident Commander, Comms Lead, Scribe, Responders.
   - Auto-create dedicated war-room channel + video bridge.
2. **Situation Awareness (Understand what's broken)**
   - Incident dashboard: affected services, linked alerts, recent deploys/changes.
   - Service catalog + dependency map to show blast radius.
   - AI assistant: summarizes alerts/logs, suggests likely cause & similar past incidents and runbooks.
3. **Communication Hub (Communicate updates)**
   - Update templates per audience (engineering, leadership, customers).
   - AI-drafted status updates from the timeline; human approves.
   - Scheduled update reminders (e.g., every 30 min for SEV1).
   - Publish to Slack/email/public status page in one action.
   - Stakeholder subscription so they stop pinging responders.
4. **Action Tracker (Track actions)**
   - Tasks with owner, status, due time; create from chat messages.
   - Decision log (what was decided, by whom, why).
   - Follow-up items synced to Jira/Linear after resolution.
5. **Timeline & Postmortem (Document what happened)**
   - Automatic timeline: alerts, role changes, chat highlights, tasks, status changes.
   - AI-generated postmortem draft (summary, impact, root cause, timeline, action items).
   - Blameless postmortem template, review workflow.
   - Metrics: MTTA, MTTR, incident frequency by service, follow-up completion.

## 6. Key Differentiators
- **Single source of truth** — every artefact linked to the incident.
- **Automation-first** — reduces manual toil under stress.
- **AI copilot** — summarization, update drafting, postmortem generation, similar-incident retrieval.
- **Learning loop** — postmortem follow-ups are tracked to completion, so incidents don't repeat.

## 7. Success Metrics
- ↓ MTTA (time to acknowledge) and ↓ MTTR (time to resolve)
- ↓ "any update?" interruptions; ↑ on-time status updates
- 100% SEV1/SEV2 incidents with postmortem within 5 days
- ↑ follow-up action completion rate; ↓ repeat incidents

## 8. MVP Scope (proposal)
**In:** declare incident, severity, roles, task tracker, live timeline, status updates with templates, postmortem auto-draft, basic dashboard.
**Later:** deep monitoring integrations, dependency maps, public status page, analytics, on-call scheduling.

## 9. Open Questions for Next Step
1. Build form: working web app prototype vs. product spec/design doc?
2. Tech stack preference (e.g., React + Node/Python, DB)?
3. Include AI features (Claude API) in MVP?
4. Integrations to mock (Slack, PagerDuty, Jira) or skip?
