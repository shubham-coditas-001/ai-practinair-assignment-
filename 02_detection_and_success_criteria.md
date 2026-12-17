# Part 2 — Detection (the "Start") & Success Criteria

## A. How do we know the system is broken? (Detection / Intake)

The analysis earlier started at "Declare". But an incident starts **before** that, when something notices the failure. If detection is slow or noisy, everything after it is late. IncidentHub must therefore own the **intake layer**.

### A1. Detection sources (how a failure reaches us)

| # | Source | Example | How it enters IncidentHub |
|---|--------|---------|---------------------------|
| 1 | **Monitoring / metrics alerts** | CPU 100%, error rate > 5%, latency p99 > 2s (Prometheus, Datadog, CloudWatch, Grafana) | Webhook → alert endpoint |
| 2 | **Synthetic / uptime checks** | Health-check URL returns 500 or times out | Built-in uptime pinger or webhook |
| 3 | **Log-based alerts** | Spike of `ERROR`/exceptions (ELK, Loki, Sentry) | Webhook |
| 4 | **Deploy / CI-CD events** | A deploy just went out (GitHub Actions, ArgoCD) | Event feed; links to alerts as "likely cause" |
| 5 | **Customer / support reports** | Support tickets: "can't log in" (Zendesk, Intercom) | Ticket integration or manual "Report issue" form |
| 6 | **Humans (engineers/staff)** | Engineer notices something odd | Web "Report incident" button, Slack `/incident` |
| 7 | **Third-party status** | AWS / Stripe outage | Status-page feed subscription |

### A2. Intake pipeline (Alert → Incident)

```
 Signals (alerts, checks, logs, tickets, humans)
        │
        ▼
 1. INGEST      – one generic webhook API + native integrations; normalize to a common Alert format
        │         {source, service, severity, title, description, timestamp, fingerprint}
        ▼
 2. DEDUPLICATE – same fingerprint within a time window = same alert (counter++), no new noise
        │
        ▼
 3. CORRELATE   – group related alerts (same service / dependency / time window / recent deploy)
        │         into ONE candidate incident  → avoids alert storms
        ▼
 4. TRIAGE      – rules decide severity:
        │           • critical service + customer-facing + error rate high → SEV1 (auto-declare)
        │           • medium → page on-call to acknowledge and decide
        │           • low → create ticket only, no page
        ▼
 5. NOTIFY      – page on-call (push / SMS / phone call / Slack) using on-call schedule;
        │         escalate to next level if not acknowledged in N minutes
        ▼
 6. DECLARE     – on-call ACKs → "Declare incident" (or auto-declared for SEV1)
                  → war room, roles, timeline start  (the rest of the lifecycle)
```

### A3. Key design rules for detection
- **Signal over noise:** dedup + correlation + severity rules, so people are paged only for real problems (avoid alert fatigue).
- **Service catalog is the backbone:** every alert maps to a service → owner team → on-call → runbook.
- **Escalation guarantees a human responds:** unacknowledged page → secondary → manager.
- **Humans can always declare:** detection is not only automatic; anyone can raise an incident.
- **Time stamps from first signal:** the timeline starts at the *first alert*, not when someone declared — so we measure the real detection delay.

### A4. Updated lifecycle
```
Signal → Ingest/Dedup/Correlate → Triage → Page/Ack → Declare → Mobilize → Diagnose
       → Mitigate → Resolve → Postmortem → Follow-up actions → (prevent next signal)
```

---

## B. What does success look like for this app?

### B1. North-star metric
**Mean Time To Resolve (MTTR) of SEV1/SEV2 incidents** — the less time production is broken, the less business impact.

### B2. Success metrics by lifecycle stage

| Stage | Metric | Definition | Target (example) |
|-------|--------|-----------|------------------|
| Detect | **MTTD** – Mean Time To Detect | first failure → first alert | < 5 min |
| Detect | **Alert noise ratio** | alerts not leading to action / all alerts | < 30% |
| Detect | **% incidents detected by monitoring (not customers)** | auto-detected / total | > 80% |
| Respond | **MTTA** – Mean Time To Acknowledge | page sent → on-call ack | < 5 min (SEV1) |
| Respond | **Time to assemble** | declare → IC + responders joined | < 10 min |
| Resolve | **MTTM / MTTR** | declare → mitigated / resolved | 30% ↓ vs baseline |
| Communicate | **Update cadence compliance** | updates sent on schedule / expected | > 90% |
| Communicate | **Stakeholder interruptions** | "any update?" pings to responders | 50% ↓ |
| Track | **Actions with owner** | tasks with owner & status / all tasks | 100% |
| Document | **Postmortem completion** | SEV1/2 with postmortem within 5 working days | 100% |
| Learn | **Follow-up completion** | postmortem actions closed within due date | > 80% |
| Learn | **Repeat incident rate** | incidents with same root cause | ↓ quarter over quarter |

### B3. Product / adoption success
- **Adoption:** ≥ 90% of production incidents managed inside IncidentHub (not side channels).
- **Speed to declare:** incident declared in < 30 seconds (one click / one command).
- **User satisfaction:** responder survey / NPS after incidents ≥ +30.
- **Toil reduced:** time to write a postmortem drops from hours to < 30 min (thanks to auto timeline + AI draft).

### B4. Success criteria for our MVP / assessment demo
The prototype is successful if it can show, end to end:
1. An alert arrives via webhook (simulated) → deduplicated → creates/updates an incident.
2. On-call is notified and acknowledges; incident declared with severity and roles.
3. Dashboard shows affected service, linked alerts, recent deploy.
4. Tasks created and assigned; status updates posted from templates (AI-drafted optional).
5. Timeline is built automatically.
6. On resolve, a postmortem draft is generated from the timeline.
7. Metrics page shows MTTD, MTTA, MTTR for the incident(s).
