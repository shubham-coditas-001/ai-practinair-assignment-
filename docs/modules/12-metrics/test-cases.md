# MOD-12 Metrics — test cases

Fixture F1: started 10:00, detected 10:02, paged 10:02, acked 10:06, declared 10:09, mitigated 10:39, resolved 11:09.

| ID | Level | P | Given / When / Then |
|---|---|---|---|
| TC-12.1-1 | Unit | P0 | F1 gives TTD 2 min, TTA 4 min, TTM 30 min, TTR 60 min |
| TC-12.1-2 | Unit | P0 | An incident that was never paged has no TTA, shown as "–", not 0 |
| TC-12.1-3 | Integration | P0 | Moving `started_at` earlier updates TTD |
| TC-12.2-1 | E2E | P0 | The dashboard shows MTTD, MTTA and MTTR matching a hand-calculated seed set |
| TC-12.2-2 | Integration | P0 | TTR of 30, 60 and missing gives MTTR 45 with sample "2 of 3" |
| TC-12.2-3 | Integration | P0 | Filters by severity, service, team and period combine correctly |
| TC-12.2-4 | Integration | P0 | An incident on two services counts once in the total |
| TC-12.2-5 | Integration | P0 | Deleted, merged and unresolved incidents are excluded from MTTR |
| TC-12.2-6 | E2E | P0 | A period with no incidents shows an empty state, not zeros |
| TC-12.3-1 | Integration | P1 | 10 alerts, 2 acked and 3 linked (no overlap), give a 50% noise ratio |
| TC-12.4-1 | Integration | P1 | Late and missing postmortems both lower completion; those not yet due are left out |
| TC-12.4-2 | Unit | P1 | A 2 h SEV1 with updates in 3 of its 4 intervals gives 75% cadence |
| TC-12.N-1 | Load | P0 | With 10k incidents, the dashboard loads in under 3 s |
