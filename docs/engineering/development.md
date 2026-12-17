# Development guide

> Commands below are the contract the M1 scaffold must provide. They do not work until M1 is built.

## 1. Prerequisites
Node.js 22 LTS or newer, pnpm, Docker Desktop, Git.

## 2. First run
```
git config core.hooksPath .githooks
pnpm install
cp .env.example .env
docker compose up -d postgres mailpit otel
pnpm db:migrate && pnpm db:seed
pnpm dev            # web on http://localhost:3000
pnpm worker:dev     # second terminal: escalations, emails, reminders
```
Without the worker, pages are not delivered and nothing escalates.

| Local tool | URL |
|---|---|
| App | http://localhost:3000 |
| Mailpit (caught email) | http://localhost:8025 |
| Grafana (traces, logs, metrics) | http://localhost:3001 |

## 3. Scripts
| Script | Purpose |
|---|---|
| `pnpm dev` / `worker:dev` | Run with reload |
| `pnpm lint` / `format` / `typecheck` | Static checks |
| `pnpm test` / `test:coverage` | Unit and integration tests |
| `pnpm test:e2e` | Playwright |
| `pnpm db:migrate` / `db:seed` / `db:reset` | Database |
| `pnpm build` / `start` / `worker:start` | Production mode |

## 4. Conventions
- TypeScript `strict`, no `any`. Infer types from Zod schemas, so forms and APIs share one definition.
- Service functions take an explicit context: `ackPage(ctx, input)`, where `ctx` carries actor, transaction and clock. Injecting the clock makes escalation and metrics testable.
- Throw typed domain errors (`NotFoundError`, `ForbiddenError`, `InvalidTransitionError`); one mapper turns them into HTTP or form errors.
- Server Components read; Server Actions mutate. Client Components only where interaction needs them.
- Never edit a migration that has been merged.
- Add shadcn/ui components with its CLI. Put behaviour in wrappers, not in `components/ui/`.

## 5. Adding a feature
Spec → failing test → migration → `src/server/<module>` → action or route → UI → logs/spans → docs → `conversation.txt`. See `delivery-plan.md` §4.

## 6. Common problems
| Symptom | Check |
|---|---|
| Alert stored, no email | Is the worker running? Then Mailpit, then `notification_deliveries` |
| Page never escalates | Worker running? Policy assigned to the service? Level timeout? |
| UI does not update live | `DATABASE_DIRECT_URL` must bypass the pooler |
| Times look wrong | Stored UTC? User timezone set? |
