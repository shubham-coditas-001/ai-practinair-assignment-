# MOD-09 Communication hub — spec

**Implements:** FR-9 · **Milestone:** M4; status page M5; AI draft M6 · **Depends on:** MOD-05, MOD-06, MOD-10 · **Data:** `status_updates`, `subscriptions`, `update_templates`

## Purpose
Stakeholders get answers without interrupting responders.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-9.1 | P0 | Updates are published to one audience: internal, stakeholders or public |
| FR-9.2 | P0 | A template per status fills `{{service}}`, `{{impact}}` and `{{next_update}}` |
| FR-9.3 | P0 | An overdue update reminds the Comms Lead, or the IC if there is none: SEV1 at 30 min, SEV2 at 60 min |
| FR-9.4 | P0 | Users subscribe to an incident or service and receive updates in-app and by email |
| FR-9.5 | P1 | `/status` shows service health and public updates without login |
| FR-9.6 | P1 | AI drafts an update; a human must edit or approve it before publishing |

## Audiences
| Audience | Seen by |
|---|---|
| Internal | Responders and Admins |
| Stakeholders | All signed-in users; sent to subscribers |
| Public | Everyone, on `/status`; also sent to subscribers |

An internal update is sent only to subscribers who are Responders or Admins.

## Rules
- Published updates cannot be edited or deleted; publish a correction. This keeps the record honest, as recipients already have the email.
- Publishing is blocked while any `{{placeholder}}` is unfilled.
- Publishing may also change the incident status, in the same transaction.
- The cadence clock starts at `declared_at` and restarts with each update for **any** audience. It stops at resolve. A severity change recalculates it from the last update.
- One reminder per missed interval; `next_update_due_at` is stored so the worker can query it.
- Resolving a service subscription: an incident affecting that service at publish time. Someone subscribed twice receives one message.
- Subscribers are signed-in users. The PRD's data model allows an email-only subscriber; that needs public sign-up and unsubscribe handling, so it is deferred.
- Markdown is limited to bold, lists and links, and is sanitised.
- Public pages never show internal titles, people, alerts or service keys. An incident appears on `/status` only after its first public update.

## Interfaces
- `publishUpdate`, `renderTemplate`, `subscribe`, `unsubscribe`, `getPublicStatus()`
- `/status` is cached for 30 s, so it survives a traffic spike during an outage
