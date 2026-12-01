# Phase 23d — Payment expiry sweep, notices and receipt retention (Group L)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q1 A - a receipt sent before the sweep stops the auto-cancel; the row stays PENDING until BTC confirms or rejects -->

**Status: completed (268cd8e)** · **Schema migration: no** (columns from P23a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-23d-payment-expiry-sweep-notices-and-receipt-retention.md`
Blocked by: P23a (K). Parallel with: P23b, P23c. Sole owner of `apps/worker/**` in L.

## Related Code Files
- **Create:** `apps/worker/src/public-mail/{registration-payment-expiry.ts, registration-payment-expiry.test.ts, account-notice-expiry.test.ts}`, `apps/worker/src/processors/{payment-receipt-retention.ts, payment-receipt-retention.test.ts}`
- **Modify:** `apps/worker/src/public-mail-worker.ts` (76 lines: scheduler + dispatch), `public-mail/account-notice-processor.ts` (91: expiry + refund line), `public-mail/account-notice-templates.ts` (110: copy), `public-mail/account-notice-redrive.ts` (61: expired rows), `apps/worker/src/media-worker.ts` (67: retention in the cleanup job)
- **Delete:** none
- **Must not touch:** `packages/**` (frozen after K), `apps/api/**` (P23b/P23c), `account-notice-processor.test.ts` (275 lines; new cases go to `account-notice-expiry.test.ts`), `docs/**`.

## Context Links
- Decision 3 (binding): unpaid registrations auto-cancel after the per-event deadline when no payment is confirmed in time; the registrant is notified through the existing mail notice path.
- Mail path: id-only job `send-account-notice` (`packages/shared/src/account-notice-job.ts:1-24`, jobId `pnotice-registration-<id>`); processor re-reads the row, sends only APPROVED/REJECTED today (`account-notice-processor.ts:58-90`, `:67`); templates `account-notice-templates.ts:26-110`; redrive every 15 min for `notifiedAt IS NULL` decided 10 min–7 days ago (`account-notice-redrive.ts:25-61`); scheduler pattern `public-mail-worker.ts:48-58`.
- Media cleanup job (storage + prisma deps, every `MEDIA_CLEANUP_INTERVAL_MINUTES`): `media-worker.ts:31-61`.
- Real-DB test pattern with the `_test` guard and a real BullMQ queue: `account-notice-redrive.test.ts:1-40`, `public-auth-expiry-sweep.test.ts:6-17`.
- Contract from P23a (copied):
```ts
REGISTRATION_PAYMENT_EXPIRY_JOB = 'registration-payment-expiry'; PAYMENT_RECEIPT_RETENTION_DAYS = 30
Registration: feeVnd Int, paymentDueAt DateTime?, paidAt DateTime?, receiptKey/receiptMime/receiptUploadedAt, cancelReason RegistrationCancelReason? (REGISTRANT | PAYMENT_EXPIRED), @@index([status, paymentDueAt])
CHECK: cancelReason only with status CANCELLED; receipt columns all NULL or all set
```

## Overview
Priority P1. Effort M (~1.5 d).
1. Repeatable job every 5 min on the `public-mail` queue: PENDING fee registrations with no `paidAt` and no receipt (`receiptUploadedAt` NULL) whose `paymentDueAt` has passed become CANCELLED with `cancelReason = PAYMENT_EXPIRED`, audited as SYSTEM, and get the decision mail (id-only job).
2. Mail copy for the expiry; a refund line in the rejection mail when the row was paid; redrive covers expired rows.
3. Receipt retention: objects and columns cleared 30 days after the event's end date.

## Key Insights
- Set-based and race-safe: `updateManyAndReturn` with the full predicate (`id IN batch, status PENDING, feeVnd > 0, paidAt NULL, receiptUploadedAt NULL, paymentDueAt < now`). Under READ COMMITTED a concurrent confirm/cancel/reject holds the row lock; the UPDATE waits, re-evaluates the predicate on the new row and skips it. No extra lock, so the lock order is untouched.
- Batch 100 ids ordered by `paymentDueAt` (index `status, paymentDueAt`); the rest follow next run. Several workers: the scheduler id is fixed, and a duplicate run updates 0 rows.
- Notices after commit: same `ACCOUNT_NOTICE_JOB` + `accountNoticeJobOptions('REGISTRATION', id)`. A failed enqueue is counted; the redrive re-sends (row is the outbox: `notifiedAt IS NULL`, `cancelledAt` in the window).
- The processor decides the template from the row: `CANCELLED` + `PAYMENT_EXPIRED` → EXPIRED copy; other CANCELLED rows stay `skipped-stale` (a visitor's own cancel is never mailed). REJECTED with `paidAt` adds one fixed refund line (no amount, no account).
- Retention removes the object first, then clears the columns with a compare-and-set on `receiptKey` (idempotent; a crash between the two retries on the next run).
- Q1 = A (Validation Session 3): `receiptUploadedAt: null` is part of the predicate. A receipt sent before the sweep stops the auto-cancel; the row stays PENDING until BTC confirms or rejects. A receipt upload racing the sweep is safe: both are single-row writes on `status = PENDING`, so whichever commits first wins and the other re-evaluates.

## Requirements
- `expireUnpaidRegistrations(prisma, queue, logger, now = new Date()): Promise<{ scanned; expired; notified; failed }>`; scheduler `registration-payment-expiry-5min`, `{ every: 300_000 }`, `removeOnComplete { count: 20 }`, `removeOnFail { count: 100 }`.
- Audit per expired row (same tx, `createMany`): `{ actorType: SYSTEM, actorId: 'system', action: 'registration.expire', entity: 'Registration', entityId, before: { status: 'PENDING' }, after: { status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED' } }`.
- Template `REGISTRATION_EXPIRED` vi: subject "Đăng ký thi đấu đã hủy vì hết hạn chuyển khoản", intro "Ban tổ chức chưa nhận được lệ phí đúng hạn nên đăng ký thi đấu của bạn đã tự hủy. Bạn có thể đăng ký lại nếu giải còn nhận đăng ký.", cta "Xem đăng ký"; en: "Your tournament registration was cancelled because the fee was not received in time" / "…You can register again while registration is open." / "View registration". Refund line vi "Nếu bạn đã chuyển lệ phí, BTC sẽ liên hệ để hoàn tiền." / en "If you paid the fee, the organisers will contact you about a refund." (wording for a person to read; same tone as `:38-47`).
- Redrive: registrations `notifiedAt NULL` AND (`status IN (APPROVED, REJECTED)` with `reviewedAt` in the window OR `status CANCELLED, cancelReason PAYMENT_EXPIRED` with `cancelledAt` in the window); claims unchanged.
- Retention `cleanupExpiredReceipts(deps, now)`: rows with `receiptKey` set and `subEvent.event.endDate < today(UTC) − 30 days`, batch 200; returns the count; the media cleanup job returns `{ expired, stuck, receipts }`.
- Logs: ids and counts only; never e-mail, names, keys of other buckets.
Non-functional: files < 200; no new dependency.

## Implementation Steps
1. `registration-payment-expiry.ts` + real-DB/Redis test.
2. Scheduler + dispatch in `public-mail-worker.ts` (redrive dispatch stays as is).
3. Processor select adds `cancelReason`, `paidAt`; template keys + refund line; expiry test file.
4. Redrive OR-query + cases in `account-notice-expiry.test.ts`.
5. `payment-receipt-retention.ts` + test (LocalObjectStorage in a temp dir); wire into `media-worker.ts`.
6. Checks; record the `_test` target.

## Tests (F = must fail on HEAD)
- Sweep (real Postgres + Redis, owned `QUEUE_PREFIX`): **F** due-passed unpaid → CANCELLED/PAYMENT_EXPIRED + SYSTEM audit + one job `pnotice-registration-<id>`; paid, future-due, free and already-cancelled rows untouched; second run expires 0; **F** a confirm committed while the sweep waits on the row → row stays PENDING/paid; **F** due-passed unpaid row with a receipt untouched (Q1 = A).
- Notices: **F** expired row → sent with the expiry subject; visitor-cancelled row → `skipped-stale`; **F** rejected + paid → refund line; rejected unpaid → none; **F** redrive picks an expired row cancelled 20 min ago, not one cancelled 5 min ago.
- Retention: **F** event ended 31 days ago → object gone + columns NULL; 29 days → kept; second run 0; missing object → columns still cleared.
- Regression: all `apps/worker` tests (`account-notice-*`, `public-auth-expiry-sweep`, `media-*`, `worker-*`).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker lint
pnpm --filter @kamito/worker exec vitest run src/public-mail src/processors/payment-receipt-retention.test.ts
pnpm --filter @kamito/worker test
```
Worker DB tests count as a DB-backed suite: not while P23b/P23c run API e2e (lead sequences).

## Todo List
- [x] F tests red on HEAD · [x] sweep + scheduler · [x] expiry/refund mail + redrive · [x] receipt retention · [x] worker suite green

## Success Criteria
- An unpaid fee registration is cancelled within 5 minutes after its due time, exactly once, with one mail; a confirmed one never is.
- Receipts do not outlive the event by more than 30 days (+ one cleanup interval).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Organizer confirms late → genuine payer cancelled | M×M | Inbox sorts AWAITING by due time (P23c/P24b); Q1 option A; deadline per event |
| Sweep cancels a just-confirmed row | L×H | Predicate CAS under the row lock; e2e on the race |
| Mail storm after an outage | L×L | Batch 100 per 5 min; jobs deduped by id |
| Retention deletes needed evidence | L×M | 30 days after the event's end; constant in shared |

## Security Considerations
- Jobs carry ids only; mails carry no amount, account or receipt; the refund line is fixed text.
- SYSTEM audit for every automatic cancel; private objects deleted by key, never listed.

## Next Steps
- P25a extends the sweep update to clear proposed-partner personal data (handoff of `registration-payment-expiry.ts` in M).
- Docs after L: `online-registration.md` (expiry, mails, retention), `deployment-guide.md` (job list).

## Unresolved questions
- None for the user. Q1 answered A in Validation Session 3.
