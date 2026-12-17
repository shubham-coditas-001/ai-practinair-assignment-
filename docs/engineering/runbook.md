# Operations runbook

For whoever operates IncidentHub. Commands depend on the hosting platform and are added when it is chosen.

## If IncidentHub itself is down
1. Tell responders to use the fallback: the customer's chat channel and a printed or offline on-call list. **Agree on both before go-live.**
2. Restore the service using the procedures below.
3. Record the incident in IncidentHub afterwards, with the true `started_at`.

## Procedures
| Symptom | Likely cause | Check | Fix |
|---|---|---|---|
| **Pages not arriving** | Worker down | `/api/health` worker field, heartbeat age | Restart the worker. The sweep picks up overdue pages within a minute |
| | Email provider failing | `notification_failures_total`, delivery errors | Switch `EMAIL_PROVIDER`, restart; call on-call directly meanwhile |
| | Nobody on call | On-call page for the team | Add an override or fix the rotation |
| **Alerts rejected** | 401: bad key | Integration's last-used time | Issue a new key, update the sender |
| | 422: unknown service | Response details | Create the service or correct `service_key` |
| | 429: flood | Ingest rate by integration | Fix the noisy monitor; raise the limit only if legitimate |
| **Too many incidents** | Dependencies missing, or unstable fingerprints | Compare fingerprints of similar alerts | Add the dependency; remove timestamps or hosts from the fingerprint |
| **Live updates stale** | Listener lost or pooled | `sse_connections`, `DATABASE_DIRECT_URL` | Fix the URL, restart `web`. Polling covers the gap |
| **Queue growing** | Slow or failing job | Oldest job age by queue | Fix the failure, then scale workers |
| **Everything slow** | Database | Connections, slow queries, locks | End the blocking query; add an index through a migration |
| **AI errors** | Provider or key | `ai_requests_total` by status | Set `AI_ENABLED=false`; nothing else depends on it |

## Routine work
| When | Task |
|---|---|
| Weekly | Review failed deliveries and the noisiest services |
| Monthly | Apply dependency updates; deactivate leavers |
| Quarterly | Restore a backup; rotate secrets; run a game day |

## Game day
On staging: fire a critical alert, ignore the first page, stop the worker, restart it, and confirm level 2 is paged. Ack by email, run the incident to resolution, then check the timeline and metrics are correct. Turn each surprise into a task.
