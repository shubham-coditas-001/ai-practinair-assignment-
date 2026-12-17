# AGENTS.md — rules for every contributor (human or AI)

This is the rule book for IncidentHub. `CLAUDE.md` imports it, so all agents follow the same rules.

## 1. Read before you work
1. `requirement.md` — the PRD and source of truth for scope.
2. `docs/engineering/decisions.md` — where the PRD is silent or contradicts itself, this decides.
3. `docs/modules/<module>/spec.md`, `test-cases.md` and `design.md` for the module you are touching.
4. `docs/design/DESIGN_GUIDE.md` before any UI work.
5. The engineering guide for your activity (see the index in `README.md`).

If documents disagree, precedence is: `decisions.md` → `requirement.md` → module spec → other docs. Fix the stale document in the same change.

## 2. Conversation log rule (mandatory)
**Every change, by anyone, is recorded in `conversation.txt` in the same commit.** This covers code, docs, configuration, scope and decisions.

- Append at the end. Never rewrite or delete earlier entries; correct a mistake with a new entry.
- Discussions that change direction are logged even when no file changes.
- Never log secrets, API keys, tokens or customer data.
- Use this format:

```
-------------------------------------------------------------
[USER]            <- or [<NAME>] when a teammate made the change directly
What was asked for, or why the change was needed.

[ASSISTANT]       <- or omit when no agent was involved
Date: YYYY-MM-DD
Modules: MOD-04, MOD-06 (or "project-wide")
- What changed, and in which files.
- Decisions made, and why (link the D-number if one was added).
- What was verified, and what is still open.
```

`.githooks/pre-commit` rejects a commit that does not include `conversation.txt`. Enable it once per clone:

```
git config core.hooksPath .githooks
```

Do not bypass it with `--no-verify`.

## 3. Change rules
| If you change... | Also update, in the same commit |
|---|---|
| Behaviour or scope of a requirement | module `spec.md`, module `test-cases.md`, and `requirement.md` if the PRD itself changed |
| A screen or component | module `design.md`; `DESIGN_GUIDE.md` if it is a shared pattern |
| Database schema | a versioned migration and `docs/engineering/architecture.md` §4 |
| A cross-cutting choice, or anything the PRD left open | a new entry in `decisions.md` |
| An environment variable | `docs/engineering/deployment.md` §3 |
| Logs, spans, metrics or alerts | `docs/engineering/observability.md` |
| A failure mode or operating procedure | `docs/engineering/runbook.md` |
| Module status | the module table in `README.md` |
| Anything at all | `conversation.txt` |

## 4. Engineering rules
- Work one module at a time, in the build order in `docs/engineering/delivery-plan.md`.
- Keep requirement IDs traceable: name tests after their case, e.g. `TC-4.4-1 dedups an open alert`.
- Business logic lives in `src/server/<module>/`. Route Handlers, Server Actions and jobs only validate, authorise and delegate.
- Every server entry point validates with Zod and checks permissions on the server. Hiding a button is not authorisation.
- Every incident state change writes its timeline event in the same transaction.
- Store UTC; render in the user's timezone.
- UI is built from shadcn/ui components and semantic tokens. No second component library, no raw hex colours.
- AI output is always a labelled draft. No code path publishes it without a human action.
- Do not silently invent product behaviour. Record an assumption in `decisions.md`, or ask.

## 5. Definition of done
- [ ] P0 acceptance criteria in the module spec are met
- [ ] The module's P0 test cases are automated and pass
- [ ] Lint, type-check, unit and e2e suites pass
- [ ] Logs and spans exist for new server operations
- [ ] UI passes the review checklist in `DESIGN_GUIDE.md`
- [ ] Documents in §3 are updated, including `conversation.txt`

Report results honestly: say what was not run, and include the output of anything that failed.

## 6. Git
- Branch from `main`: `feat/mod-04-dedup`, `fix/mod-03-escalation-race`, `docs/...`.
- Conventional Commits with the module as scope: `feat(mod-04): deduplicate open alerts`.
- One logical change per commit. Merge by reviewed pull request once a remote exists.
- Never commit `.env` files, credentials or customer data.

Commits are authored under the contributor's own account, with no AI co-author line or mention of an AI tool.
