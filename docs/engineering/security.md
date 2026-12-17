# Security guide

## 1. What we protect
Incident details (they can reveal weaknesses), user contact data, integration keys, and the paging path itself: an attacker who can silence or flood it hides an outage.

## 2. Controls
| Threat | Control | Module |
|---|---|---|
| Password guessing | bcrypt cost 12; rate limit per account and IP; identical error for unknown user and wrong password | MOD-01 |
| Deactivated user keeps access | JWT sessions re-check `active` and `role` in the database on each request | MOD-01 |
| Missing permission check | Central `can(actor, action, resource)`; a test calls every mutation as a Viewer | all |
| Forged alerts | Key per integration, stored as SHA-256 (keys are long and random), shown once, revocable | MOD-04 |
| Alert flood | Rate limit, 256 kB body limit, dedup, correlation | MOD-04 |
| Forged or replayed ack | Signed, page-bound, 24 h token; POST only | MOD-05 |
| XSS through alert text or Markdown | React escaping; sanitise rendered Markdown; Content-Security-Policy | MOD-07, 09, 11 |
| Dangerous links | Runbook, war-room and ticket URLs allow `http(s)` only | MOD-02, 06, 08 |
| CSRF | Same-site cookies, Server Action origin check | all |
| SQL injection | Prisma; parameterised raw SQL only | all |
| SSRF through `health_url` | Admin only; block private, loopback and metadata addresses after DNS resolution; no redirects; opt-in allowlist for internal hosts | MOD-04 |
| Internal detail on the public page | Public queries select only `audience=public` updates and the service display name | MOD-09 |
| Prompt injection through alert text | Incident data is passed as untrusted data; the model has no tools; a human approves output | MOD-13 |
| Data sent to the AI provider | Off by default; emails, phones and secrets redacted first; customer consent required | MOD-13 |

## 3. Secrets
Only in environment variables or the platform's secret store. Never in code, logs, `conversation.txt` or client bundles. If one leaks: revoke it, issue a new one, check usage, then record the event without the value.

## 4. Review triggers
Run a security review when a change touches authentication, permissions, public endpoints, webhooks, token handling, outbound requests or AI. CI also runs dependency and secret scanning.

## 5. Before production
- [ ] HTTPS with HSTS; security headers set
- [ ] Seed users and the simulator disabled
- [ ] Viewer mutation test passes
- [ ] Data retention period agreed with the customer
