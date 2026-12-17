# MOD-01 Auth & users — spec

**Implements:** FR-1 · **Milestone:** M1 · **Depends on:** none · **Data:** `users`, `team_members`, `notification_preferences`

## Purpose
Let the right people in and define what each may do. Every other module relies on its permission check.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-1.1 | P0 | A user signs in with email and password; the password is stored only as a bcrypt hash; failures do not reveal whether the email exists |
| FR-1.2 | P0 | Pages, actions and APIs enforce the matrix below on the server |
| FR-1.3 | P0 | Admin creates, edits and deactivates users and assigns teams; deactivation ends access on the next request |
| FR-1.4 | P1 | Users edit their name, phone, timezone and notification preferences |
| FR-1.5 | P2 | Google/GitHub sign-in works for an existing active user with the same verified email; it never creates users |

## Permission matrix (used by all modules)
| Action | Admin | Responder | Viewer |
|---|---|---|---|
| View incidents, services, metrics | ✔ | ✔ | ✔ |
| Report an issue, subscribe | ✔ | ✔ | ✔ |
| Ack alerts and pages, declare, tasks, notes, decisions | ✔ | ✔ | ✘ |
| Change severity/status, assign roles, resolve | ✔ | IC, or anyone while IC is empty | ✘ |
| Reopen, or move status backward | ✔ | IC | ✘ |
| Publish status updates | ✔ | IC or Comms Lead | ✘ |
| Edit a postmortem | ✔ | Owner or incident participants | ✘ |
| Publish a postmortem | ✔ | Owner | ✘ |
| Manage users, teams, services, schedules, keys, rules, simulator | ✔ | ✘ | ✘ |

A Viewer cannot hold an incident role.

## Rules
- Emails are unique, compared case-insensitively. Passwords are at least 12 characters.
- Lock sign-in for 15 minutes after 5 failures for the same account and IP.
- The last active Admin cannot be deactivated or demoted.
- Users are deactivated, never deleted, so history keeps its names.
- Deactivating someone on a rotation or policy warns the Admin and lists the affected schedules.
- Admins set an initial password, which the user must change at first sign-in. Self-service reset by email is not in the PRD, so it is out of scope.

## Interfaces
- `requireUser()`, `can(actor, action, resource)`, `assertCan(...)`
- Actions: `signIn`, `signOut`, `createUser`, `updateUser`, `setUserActive`, `updateProfile`, `changePassword`
