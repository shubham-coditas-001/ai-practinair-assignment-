# MOD-03 On-call & escalation — test cases

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-3.1-1 | Unit | P0 | Users A, B, C: weeks 0–3 give A, B, C, A |
| TC-3.1-2 | Unit | P0 | One second before and at handover gives the old user, then the new one |
| TC-3.1-3 | Unit | P0 | Handover stays at 09:00 local across a daylight-saving change |
| TC-3.1-4 | Unit | P0 | A deactivated user is skipped |
| TC-3.2-1 | Integration | P0 | The endpoint returns the current user and shift end; 401 without a session |
| TC-3.2-2 | E2E | P0 | The on-call page shows the current person for every team |
| TC-3.3-1 | E2E | P0 | Admin builds a three-level policy and reorders it; the order persists |
| TC-3.3-2 | Integration | P0 | A policy with no levels, or a timeout below 1 minute, is rejected |
| TC-3.4-1 | Integration | P0 | Given a 5-minute timeout and no ack, when 5 minutes pass, then level 2 is paged and the timeline records it |
| TC-3.4-2 | Integration | P0 | Given an ack at 4:59, when the job runs, then nobody else is paged |
| TC-3.4-3 | Integration | P0 | Ack and timeout run concurrently: exactly one wins and level 2 is paged at most once |
| TC-3.4-4 | Integration | P0 | The escalation job is lost: the sweep escalates the page within a minute |
| TC-3.4-5 | Integration | P0 | The job runs twice: only one level-2 page exists |
| TC-3.4-6 | Integration | P0 | Last level unanswered: 3 re-pages, then Admins notified and exhaustion recorded |
| TC-3.4-7 | Integration | P0 | Nobody on call at level 1: level 2 is paged at once and Admins are notified |
| TC-3.4-8 | Integration | P0 | Alert resolves before ack: the page is cancelled and does not escalate |
| TC-3.5-1 | Unit | P1 | An override applies only within its period |
| TC-3.5-2 | Unit | P1 | With overlapping overrides, the newest wins |
