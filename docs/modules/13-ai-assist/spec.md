# MOD-13 AI assist — spec

**Implements:** FR-13; supplies FR-9.6 and FR-11.4 · **Milestone:** M6 · **Depends on:** MOD-04, 06, 08, 09, 10, 11 · **Data:** `ai_generations`

## Purpose
Save writing time under stress. The product must work fully without it.

## Requirements
| ID | P | Done when |
|---|---|---|
| FR-13.1 | P1 | "Summarize incident" describes the current situation from alerts and timeline |
| FR-13.2 | P1 | Drafts a status update for a chosen audience |
| FR-13.3 | P1 | Drafts postmortem summary and root-cause sections |
| FR-13.4 | P0 if on | Output is a labelled draft and is never published automatically |
| FR-13.5 | P0 if on | Calls the Claude API from the server; the key never reaches the client |

## Rules
**Flag.** With `AI_ENABLED` off, no AI controls render, and the endpoints return 404.

**Human control.** This module returns text only. It has no function that publishes, changes status or writes to an incident. Accepting a draft goes through MOD-09 or MOD-11, under the user's own permissions, and sets `ai_generated`.

**Grounding.**
- Use only the supplied incident data. Say "not yet known" rather than guess.
- Root cause is phrased as a hypothesis, citing the timeline entries behind it.
- Entry references in the output are checked; unknown ones are removed.

**Input safety.**
- Alert and note text is untrusted. It goes in a delimited data block, with an instruction to treat it as data. The model gets no tools.
- Redact emails, phone numbers and token-like strings before sending. Raw payloads are never sent.
- Public drafts receive only public and stakeholder updates, impact and service display names, so internal detail cannot leak into them.
- Requests respect what the requesting user may see.

**Limits.** 30 s timeout, one retry, 10 requests per user per minute. Long timelines keep highlights, status changes and the most recent entries, and the output says when it was shortened.

**Records.** `ai_generations` stores kind, model, token counts, latency, status and requester, not prompts or output.

**Model.** Set by `ANTHROPIC_MODEL`. Changing it requires re-running the evaluation.

## Evaluation
Keep 10 or more recorded incidents with expected facts. Before changing prompt or model, score: facts correct, nothing invented, right tone, no leak of internal detail in public drafts. Any leak or invented root cause blocks release.

## Interfaces
- `summarizeIncident(ctx, id)`, `draftUpdate(ctx, id, audience)`, `draftPostmortemSection(ctx, id, section)` → `{ text, citations, truncated }`
