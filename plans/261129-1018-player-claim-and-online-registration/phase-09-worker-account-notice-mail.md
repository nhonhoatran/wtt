# Phase 09 — Worker: account decision notice mails (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-09-worker-account-notice-mail.md`
Blocked by: P01, P02. Parallel with P04–P08, P10–P13.

## File ownership (this phase only)
- Create: `apps/worker/src/public-mail/{account-notice-processor.ts,account-notice-processor.test.ts,account-notice-templates.ts,account-notice-templates.test.ts}`
- Modify: `apps/worker/src/public-mail-worker.ts`
- Must not touch: `public-mail-processor.ts`, `public-mail-templates.ts` (auth mails unchanged; their `escapeHtml` is not exported → copy the 2-line helper, accepted DRY trade-off), `worker-env.ts`.

## Context Links
- `apps/worker/src/public-mail-worker.ts` (envelope zod, `UnrecoverableError`, final-failure handler), `public-mail/public-mail-processor.ts` (outcomes, safe SMTP error), `public-mail/public-mail-processor.test.ts` (test style: real test DB rows + captured `sendMail`), `public-mail/public-mail-templates.ts` (copy layout)

## Consumes (from Wave 0, exact)
- Shared (P02): `ACCOUNT_NOTICE_JOB = 'send-account-notice'`; `AccountNoticeJob { kind: 'CLAIM'|'REGISTRATION'; id: string }`; queue `QueueName.PublicMail` (same as auth mails, `PUBLIC_MAIL_SEND_JOB = 'send-public-mail'` unchanged); jobId `pnotice-<kind>-<id>`.
- Prisma (P01): `PlayerClaim {id, publicUserId, kind (CLAIM_EXISTING|NEW_PROFILE), status, locale, decisionNote?, notifiedAt?}` → `publicUser {email, emailVerified}` (row also has `playerId?`, `proposed*` — **never selected** by the worker); `Registration {id, registrantId, subEventId, status, locale, decisionNote?, notifiedAt?}` → `registrant {email, emailVerified}`, `subEvent {code, name?, nameEn?, event {name, nameEn?}}` (sub-event label = `name ?? code`, same fallback as the public serializer).
- Env (existing): `PUBLIC_SITE_URL`, `MAIL_FROM`, SMTP transport.

## Overview
Priority P2. Status: completed. Same queue, new job name. The claim/registration row is the outbox (nothing secret in it): worker reloads it, sends a generic decision mail in the row's locale, sets `notifiedAt`.

## Key Insights
- Only BTC text in the mail is `decisionNote`: read from DB (never Redis/bull-board/logs), HTML-escaped, `\n` → `<br>` in HTML, plain in text, in a labelled block ("Ghi chú từ BTC" / "Note from the organisers"). Already control-char-filtered by the admin zod.
- No player name in claim mails (avoid a minor's name in a mailbox; `/account` shows it). Same for NEW_PROFILE (decided 2026-11-29 by user): one CLAIM template pair serves both kinds — no proposed name, gender, club or birth date; explicit Prisma `select` without `proposed*`/`player`. Registration mails name event + sub-event (public data). No account name (precedent I3).
- Dedupe: `notifiedAt` + jobId. At-least-once (crash after send → one resend), same as auth mails.

## Requirements
- `handlePublicMailJob(deps, job)` dispatch: `send-public-mail` → existing path unchanged; `send-account-notice` → zod `{kind: enum, id: uuid}` else `UnrecoverableError`; other names → `UnrecoverableError`.
- Outcomes: `sent`, `skipped-missing`, `skipped-stale` (status at send time not APPROVED/REJECTED, e.g. revoked), `skipped-already-sent`, `skipped-unverified`.
- 4 templates × vi/en: CLAIM_APPROVED, CLAIM_REJECTED, REGISTRATION_APPROVED, REGISTRATION_REJECTED. CTA `${PUBLIC_SITE_URL}/${locale}/account`. Subjects generic and true for both claim kinds (e.g. "Yêu cầu hồ sơ VĐV của bạn đã được duyệt" / "Your player profile request was approved", "Đăng ký thi đấu chưa được chấp nhận").
- Logs `{jobId, kind, id, outcome}` only. Final-failure cleanup handler stays scoped to `send-public-mail`.

## Implementation Steps
1. Templates `renderAccountNotice(kind, status, locale, { eventName?, subEventName?, note? })`.
2. Processor `sendAccountNotice(deps, job, jobId)`; update `notifiedAt` with `where: { id, notifiedAt: null }`.
3. Dispatch + deps type (Prisma picks `playerClaim`, `registration`).
4. Tests (real test DB via Prisma; captured `sendMail`): each kind/status/locale; note `<script>&` escaped in HTML, present in text; no note → no block; NEW_PROFILE approved/rejected → same subject as CLAIM_EXISTING, body (HTML + text) contains neither the proposed full name, the birth date (`2010-05-04`, `04/05/2010`) nor the club; pending/revoked → `skipped-stale`; rerun → `skipped-already-sent`; unknown name / bad payload → `UnrecoverableError`; captured pino output has no email and no note text; existing worker tests unchanged.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker lint && pnpm --filter @kamito/worker test
```

## Todo List
- [x] Templates + tests
- [x] Processor + tests
- [x] Dispatch + envelope tests
- [x] Worker suite green

## Success Criteria
Worker suite green (existing 68 + new); P15 browser e2e sees the decision mail in Mailpit.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Dispatch change breaks auth mails | L×H | Existing processor/envelope tests |
| BTC note misused | L×M | Admin-only author, ≤500 chars, escaped, labelled |
| Double send | L×L | Documented at-least-once |

## Security Considerations
Payload ids only; recipient = claimant/registrant only (never the partner); no tokens involved; no submitted personal data (DOB, name) echoed in any mail.

## Next Steps
Feeds P15, P16. Rollback: revert; jobs of the new name fail unrecoverable (none enqueued once P06/P07 reverted).
