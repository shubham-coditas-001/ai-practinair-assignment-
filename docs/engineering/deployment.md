# Deployment and CI/CD

> The target design. Pipeline and images are created in M1 and finished in M6.

## 1. Environments
| Environment | Purpose | Data | Deploys |
|---|---|---|---|
| Local | Development | Seed | Docker Compose |
| CI | Verification | Created per run | Every push |
| Staging | Acceptance, demo, drills | Seed, never customer data | Automatic from `main` |
| Production | Real use | Real | Manual approval of a tagged release |

Host: any always-on container platform with managed PostgreSQL 16. The choice is **open** until the customer's cloud is known. See D-21 for why serverless alone does not fit.

## 2. Artifacts
One Docker image, two commands: `web` (`node server.js`) and `worker` (`node worker.js`). Same image means the same code and schema. Multi-stage build, non-root user, tagged with the Git SHA. Build once and promote the same image from staging to production.

`docker compose up` starts `postgres`, `mailpit`, `otel`, a one-shot `migrate` (with seed), `web` and `worker`.

## 3. Environment variables
| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Application connections, may use a pooler |
| `DATABASE_DIRECT_URL` | yes | Migrations, `LISTEN`, pg-boss; must bypass the pooler |
| `AUTH_SECRET` | yes | Session signing |
| `ACK_TOKEN_SECRET` | yes | Signs email ack links; separate so it can rotate alone |
| `APP_URL` | yes | Absolute links in email |
| `EMAIL_PROVIDER` | yes | `smtp` or `resend` |
| `EMAIL_FROM` | yes | Sender address |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | for smtp | Mail server |
| `RESEND_API_KEY` | for resend | Mail API |
| `AI_ENABLED` | no | `true` turns on MOD-13; default `false` |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | if AI on | Server only, never `NEXT_PUBLIC_` |
| `UPTIME_ALLOWED_HOSTS` | no | Comma-separated internal hosts the uptime checker may call |
| `SIMULATOR_ENABLED` | no | Default `false`; keep off in production |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | recommended | Telemetry destination |
| `LOG_LEVEL` | no | Default `info` |
| `HEARTBEAT_URL` | production | External dead-man's switch, pinged by the worker |

Validate all variables with Zod at startup and refuse to boot if one is missing. Real values live in the platform's secret store.

## 4. Pipeline (GitHub Actions)
```
Pull request:  install → lint + typecheck → unit + integration (Postgres service)
               → build → e2e → dependency and secret scan
main:          the same → build and push image → migrate staging → deploy staging → smoke test
Tag vX.Y.Z:    approval → backup → migrate production → deploy worker, web → smoke test
```

## 5. Release checklist
- [ ] Acceptance test passes on staging
- [ ] Migrations are backward compatible with the running version
- [ ] Backup taken, and a restore tested within the last quarter
- [ ] New environment variables set in production
- [ ] Nobody is in an active SEV1/2: do not deploy the incident tool mid-incident
- [ ] Release notes written; `conversation.txt` updated

**Smoke test:** `/api/health` is 200 with a fresh worker heartbeat; sign-in works; a test alert on a dedicated test service creates an alert and delivers an email; a trace appears.

## 6. Rollback
1. Redeploy the previous image tag for both `web` and `worker`.
2. Leave the schema as it is: migrations are backward compatible by rule, so old code runs on it.
3. Restore a backup only for data corruption; it loses newer incidents.
4. Roll back first and diagnose later if paging, declaring or sign-in is broken.

## 7. Backups
Managed point-in-time recovery, 7 days minimum. Proposed targets: lose at most 5 minutes of data, recover within 1 hour.
