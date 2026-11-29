# Phase 05 — Worker public-mail queue (Wave 1)

**File ownership:** `apps/worker/src/public-mail-worker.ts`, `apps/worker/src/public-mail/**`, `apps/worker/src/main.ts`

## Context Links
- Templates: `apps/worker/src/revalidate-worker.ts` (Worker shape), `apps/worker/src/media-worker.ts` (prisma via `createPrismaClient`), `apps/worker/src/main.ts:13` (ids-only rule)
- [researcher §6](../reports/researcher-261128-1309-public-auth-better-auth.md) (option A)
- `docs/code-standards.md` §Worker và queue

## Overview
Priority P1. Status: done, verified locally 2026-11-28 (worker 68/68; not committed). Post-review fixes: I3 (name removed from templates, generic greeting), I4 (hourly `PUBLIC_AUTH_RETENTION_JOB` sweep in `public-auth-expiry-sweep.ts`, on publishing queue), I5 (SMTP errors rethrown as allow-listed code, no recipient or server text). Consumes `public-mail` jobs `{ mailId }`, reloads the `PublicAuthMail` row, checks state, sends a vi/en mail through nodemailer, deletes the row.

## Consumes (Wave 0)
- C3: `QueueName.PublicMail`, `PUBLIC_MAIL_SEND_JOB`, `PublicMailJob = { mailId: string }`, attempts 5 (from `publicMailJobOptions`), link format `${PUBLIC_SITE_URL}/${locale}/verify-email#token=…` / `/reset-password#token=…` ([P01](phase-01-db-schema-and-shared-contracts.md#contract-c3-mail-job-public-mail-jobts)).
- Prisma `publicAuthMail` (with `user`), enum `PublicAuthMailKind`.
- Env `PUBLIC_SITE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER?`, `SMTP_PASSWORD?`, `MAIL_FROM`, `PUBLIC_MAIL_WORKER_CONCURRENCY` ([P02](phase-02-env-infra-and-dependencies.md)); test-only `MAILPIT_API_URL`.

## Key Insights
- Payload is an id; token lives only in Postgres for ≤24 h and is deleted after send → obeys the ids-only rule without an exception. bull-board shows nothing sensitive.
- Token in URL **fragment** (`#token=`): never sent to the client server, so never in Traefik/Next access logs or `Referer`.
- At-least-once: crash between send and delete may resend once. Acceptable for auth mail.
- No API phase file is touched: the worker never imports API code.

## Requirements
- Functional: state checks (missing row → done; `expiresAt <= now` → delete, done; `VERIFY_EMAIL` and user already verified → delete, done); send; delete row; final failure (attempt 5) deletes row.
- Non-functional: logs only `{ jobId, mailId, kind, outcome }`; nodemailer `logger:false, debug:false`; HTML escapes `user.name`; files <200 lines.

## Architecture
```
BullMQ public-mail ─▶ public-mail-worker.ts (Worker, concurrency env, prefix QUEUE_PREFIX)
   job.name !== PUBLIC_MAIL_SEND_JOB or mailId not uuid → UnrecoverableError
   └▶ public-mail/public-mail-processor.ts  sendPublicMail(deps, mailId) → 'sent'|'skipped-missing'|'skipped-expired'|'skipped-verified'
        ├ prisma.publicAuthMail.findUnique({ include: { user } })
        ├ public-mail-templates.ts  renderPublicMail(kind, locale, name, link) → { subject, text, html }
        ├ public-mail-transport.ts  createPublicMailTransport(env)  (nodemailer createTransport)
        └ prisma.publicAuthMail.delete
   worker.on('failed'): attemptsMade >= opts.attempts → deleteMany({ id })
```
Templates: subject + plain text + minimal HTML per kind × locale (vi, en). Verify: greeting, CTA link, "valid 24 h", "ignore if not you". Reset: CTA link, "valid 1 h", "ignore if not you". No tracking pixels, no remote images.

## Related Code Files
- Create: `apps/worker/src/public-mail-worker.ts`, `apps/worker/src/public-mail/{public-mail-processor.ts,public-mail-templates.ts,public-mail-transport.ts,public-mail-processor.test.ts,public-mail-templates.test.ts}`
- Modify: `apps/worker/src/main.ts` (start/stop like other workers)
- Delete: none

## Implementation Steps
1. Transport factory: `createTransport({ host, port, secure, auth: user ? { user, pass } : undefined, logger:false, debug:false })`.
2. Templates + `escapeHtml`; `buildPublicMailLink(siteUrl, locale, kind, token)` strips trailing slash, `encodeURIComponent(token)`.
3. Processor with state checks; returns outcome string (no throw for skips).
4. Worker file (mirror `revalidate-worker.ts`): validate job name/payload, call processor, `failed` handler cleanup, safe logs.
5. Wire into `main.ts` (start after publishing, stop in shutdown).
6. `public-mail-templates.test.ts`: both locales × kinds; name `<script>` escaped in HTML; link uses fragment; no `?token=`.
7. `public-mail-processor.test.ts` (real Postgres + real Mailpit, no mocks): refuse to run unless DB target is a confirmed `*_test` DB (reuse the guard idea from `apps/api/test/support/publishing-test-safety.ts`; fail, don't skip). Cases: sent (Mailpit `GET ${MAILPIT_API_URL}/api/v1/search?query=to:"<email>"` finds 1 message, subject in `en`, body link has `#token=<token>`, row deleted); expired → no message, row deleted; verified user + VERIFY → skipped; missing id → `skipped-missing`. Unique emails per run; cleanup users (cascade).
8. `pnpm --filter @kamito/worker typecheck && lint && test`.

## Todo List
- [x] Transport, templates, link builder
- [x] Processor + worker + main.ts wiring
- [x] Template tests, processor test vs Mailpit
- [x] Worker suite green (68/68, 2026-11-28)
- [x] Post-review: I3 generic greeting, I5 safe SMTP error, I4 expiry sweep (scope addition, `public-auth-expiry-sweep.test.ts`)

## Success Criteria
- [x] `pnpm --filter @kamito/worker test` passes locally (68/68, Mailpit + Postgres up). CI run not yet done (CI job uncommitted).
- [~] Enqueue → Mailpit → row gone: covered by automated `public-account.spec.ts` (reads Mailpit, 10/10) and processor test. No separate manual check on Mailpit UI. Open only if manual sign-off wanted.
- [~] Worker log lines free of token/URL/email: not re-verified in this sync. Confirm in `public-mail-processor.test.ts` before closing.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| SMTP outage loses mail | M×M | 5 attempts exponential from 10 s (~5 min span); user can resend |
| Row deleted by final-failure handler while a retry is queued | L×L | Handler runs only when `attemptsMade >= attempts` |
| Mail flagged as spam in prod | M×M | P09 documents SPF/DKIM/DMARC; plain text part included |
| Test hits dev DB | L×H | Target guard fails the test unless `*_test` confirmed |

## Security Considerations
- Token only in DB row and in the sent mail; never logged; fragment link.
- HTML escaping of user-controlled `name`; no user input in subject.
- SMTP creds only in worker env.

## Next Steps
Feeds 08 (browser e2e reads Mailpit). Rollback: revert commit; queued jobs fail as unknown queue consumer absent (jobs stay in Redis, harmless; rows expire).
