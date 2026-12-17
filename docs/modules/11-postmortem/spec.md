# MOD-11 Postmortem — spec

**Implements:** FR-11 · **Milestone:** M5; AI M6 · **Depends on:** MOD-06, MOD-08, MOD-10, MOD-12 formulas · **Data:** `postmortems`, `postmortem_comments`

## Purpose
Turn each major incident into learning, in under 30 minutes of writing.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-11.1 | P0 | Resolving SEV1/2 creates a postmortem owned by the IC, due in 5 working days (D-12) |
| FR-11.2 | P0 | It has the nine blameless sections below |
| FR-11.3 | P0 | Timeline, durations and metrics are filled automatically |
| FR-11.4 | P1 | AI drafts the summary and root cause |
| FR-11.5 | P1 | Draft → In review → Published, with reviewer comments |
| FR-11.6 | P0 | Its action items are MOD-08 follow-ups, tracked until done |
| FR-11.7 | P2 | Export as Markdown or PDF |

## Sections
| Section | Filled by |
|---|---|
| Summary | Person, optional AI draft |
| Impact: duration, users, revenue | Duration automatic; users and revenue by a person |
| Timeline | Automatic: highlights and key events |
| Root cause | Person, optional AI draft; also a category for repeat tracking |
| Contributing factors | Person |
| What went well | Person |
| What went wrong | Person |
| Action items | Follow-ups |
| Lessons learned | Person |

## Rules
- One postmortem per incident. Creation is part of the resolve transaction and safe to repeat.
- SEV3/4 get one only on request; the due-date KPI does not count those.
- Timeline and metrics are read live while in Draft and **frozen at publish**, so later data changes do not rewrite a published document.
- Publishing requires Summary, Impact, Root cause and at least one action item, or an explicit "no action needed" with a reason.
- Until FR-11.5 is built, the owner publishes directly from Draft.
- Unresolved comments warn but do not block. Reviewers are any Responder or Admin. A published document can be reopened to Draft by its owner or an Admin.
- If the incident was resolved by an Admin override with no IC, ownership goes to the person who resolved it.
- The owner is reminded 1 working day before the due date and when overdue.
- Autosave per section with a version check; a conflict never discards text.

## Interfaces
- `createForIncident(tx, incidentId)`, `updateSection`, `submitForReview`, `addComment`, `publish`, `exportMarkdown`
