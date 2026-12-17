# MOD-05 Notifications — spec

**Implements:** FR-5 · **Milestone:** M3 · **Depends on:** MOD-01 · **Data:** `notifications`, `notification_deliveries`, `notification_preferences`

## Purpose
Deliver every message through one path with retries and a record. Other modules say *what* and *to whom*; this module decides *how*.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-5.1 | P0 | The bell shows unread items within 5 s, without refresh |
| FR-5.2 | P0 | Pages and updates are emailed through SMTP or Resend |
| FR-5.3 | P1 | SMS, phone and Slack use the same provider interface, with a simulated provider |
| FR-5.4 | P0 | A page can be acknowledged or escalated in the app, and acknowledged from its email link |

## Rules
- Creating a notification and its delivery jobs joins the caller's transaction.
- Retries: 5 attempts with exponential backoff, starting at 5 s for pages and 30 s for others. A permanently failed **page** delivery alerts Admins and lets escalation continue.
- One delivery per notification and channel, enforced by a unique constraint. A crash between sending and recording may duplicate an email; that is accepted, because a lost page is worse.
- Preferences apply to everything except pages, which always use in-app and email.
- Deactivated users receive nothing.
- Ack links follow D-11. Opening one never acknowledges. An expired or used link explains the state and links to the app.

## Events
| Event | Recipients | Channels |
|---|---|---|
| `page` | On-call target | In-app, email, simulated SMS |
| `alert.notice` | Owner team | In-app |
| `incident.role_assigned`, `incident.responder_added` | That user | In-app, email |
| `incident.suggest_upgrade`, `incident.alerts_cleared` | IC | In-app |
| `update.published` | Subscribers | In-app, email |
| `update.overdue` | Comms Lead, otherwise IC | In-app, email |
| `task.assigned` | Owner | In-app |
| `postmortem.assigned`, `postmortem.due_soon` | Owner | In-app, email |
| `escalation.exhausted`, `delivery.failed` | Admins | In-app, email |

## Interfaces
- `notify({event, recipients, payload, tx})`
- `interface ChannelProvider { channel; send(message): Promise<{providerId}> }`
- `POST /api/v1/pages/:id/ack` with `{token}` or a session; a repeated ack returns 200 with the original acknowledger
