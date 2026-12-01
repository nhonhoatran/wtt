# P23d implementer report: payment expiry sweep, notices, receipt retention

Saved by the lead from the implementer's hand-back; the implementer did not write the file. Worktree: F:\wtt-wt\p23d (w4/p23d, base 66accb9), uncommitted.

## Status
DONE. The sweep predicate is `status PENDING, feeVnd > 0, paidAt NULL, receiptUploadedAt NULL, paymentDueAt < now` (Q1 A). A due-passed row with a receipt stays PENDING.

## Changes (apps/worker/src)
- New `public-mail/registration-payment-expiry.ts` (~80 lines):
  - `expireUnpaidRegistrations(prisma, queue, logger, now)` returns `{scanned, expired, notified, failed}`.
  - Selects 100 candidates ordered by `paymentDueAt`, then runs `updateManyAndReturn` with the full predicate plus `id IN`.
  - The SYSTEM `registration.expire` audit is written in the same transaction.
  - The id-only notice job is enqueued after commit. A failed enqueue is counted and the cancel is kept, because the redrive re-sends.
- New `processors/payment-receipt-retention.ts`:
  - `cleanupExpiredReceipts({prisma, storage, logger, now})` returns `{cleared, failed}`.
  - Selects rows with `receiptKey` set and `event.endDate < today(UTC) - 30 days`, 200 per batch.
  - Deletes the object first, then clears the three columns with a compare-and-set on `receiptKey`.
  - A storage throw is counted as failed and logged as a warning; the next run retries.
- `public-mail-worker.ts`: scheduler `registration-payment-expiry-5min` (`every: 300_000`, removeOnComplete 20, removeOnFail 100) and dispatch of `REGISTRATION_PAYMENT_EXPIRY_JOB`.
- `public-mail/account-notice-processor.ts`:
  - The select adds `cancelReason` and `paidAt`.
  - CANCELLED + PAYMENT_EXPIRED gets the EXPIRED template; other CANCELLED rows stay `skipped-stale`.
  - REJECTED + `paidAt` adds the refund line.
- `public-mail/account-notice-templates.ts`: `REGISTRATION_EXPIRED` vi/en copy and the refund line.
- `public-mail/account-notice-redrive.ts`: registrations with `notifiedAt NULL AND ((APPROVED|REJECTED, reviewedAt in window) OR (CANCELLED, PAYMENT_EXPIRED, cancelledAt in window))`.
- `media-worker.ts`: the cleanup job returns `{expired, stuck, receipts}`.
- New tests: `public-mail/registration-payment-expiry.test.ts`, `public-mail/account-notice-expiry.test.ts`, `processors/payment-receipt-retention.test.ts`.

## Tests
- Red on the unmodified worktree:
  - The sweep and retention test files failed on import (modules missing).
  - In the notice tests, 3 failed (expired mail, rejected-paid refund line, redrive of an expired row) and 1 passed (a visitor cancel stays `skipped-stale`).
- Green after: 3 new files with 12 tests.
- Sweep cases:
  - a due row is cancelled, with its audit and job;
  - paid, future-due, free, already-cancelled and receipt-bearing rows are left untouched;
  - a second run expires 0;
  - a confirm held in an open transaction while the sweep runs leaves the row PENDING and paid, with no job and no audit;
  - a broken queue counts a failure and the cancel is kept.
- Retention cases:
  - 31 days after the event, the object is cleared;
  - at 29 days it is kept;
  - a second run clears 0;
  - a missing object still clears the columns;
  - when storage throws, the row counts as failed and the next run clears it.
- Checks: DB target `localhost:5433/kamito_tt_w1p23d_test` printed before each run.
  - worker typecheck and lint: clean;
  - `vitest run src/public-mail src/processors/payment-receipt-retention.test.ts`: 9 files, 50 tests;
  - full worker suite: 21 files, 118 tests.

## Deviations
1. Retention tests use `LocalObjectStorage` on an OS temp dir rather than the `STORAGE_DRIVER=local` env.
2. The S3-throws-on-receipt path is covered by an injected storage whose `delete` throws, not by the real S3 driver.
3. The redrive orders registrations by `createdAt`, not `reviewedAt`, because expired rows have no `reviewedAt`.
4. The notice tests capture `sendMail` (Postgres and Redis are real), not Mailpit.

Docs impact: minor. `online-registration.md` needs the expiry, mail and retention notes; `deployment-guide.md` needs the job. P25a extends `registration-payment-expiry.ts` next.

## Review fixes

Applied after `code-reviewer-261201-p23d-payment-expiry-sweep.md` (approve-with-fixes). DB target printed before each run: `localhost:5433/kamito_tt_w1p23d_test`.

**Red before the fix (new tests, source unmodified):** 9 failed, 50 passed in the 9 phase files. Failures: I1 (yesterday-ended row cancelled; reviewer sequence expired 1 row), both mail-copy sentences, template EXPIRED and refund tests, the M4 refunded case, the M1 prefix test, and M2 (one warning per row). The compare-and-set test and the lock-wait test were already green on the old code; they pin existing behaviour.

**Green after:** phase files 9 files / 59 tests. Full worker suite 21 files / 127 tests. Typecheck and lint clean. Sweep and retention files re-run together 3 more times: 10 of 10 tests each time.

**Changes:**
- **I1:** `registration-payment-expiry.ts` adds `subEvent.event.endDate >= today (UTC date)` to the shared `due` predicate, so it covers both the candidate select and `updateManyAndReturn`. Retention is unchanged apart from M1/M2. Tests: the reviewer's sequence (receipt row, event ended 40 days ago; sweep, retention, sweep gives `expired: 0`, no audit, no job); a due unpaid row of an event that ended yesterday is not expired; one whose event ends today is expired.
- **Mail copy:** one sentence appended to the EXPIRED intro (vi "Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức." / en "If you already paid, please contact the organisers."). Tested in both locales, in the template test and through `sendAccountNotice`.
- **M1:** retention only touches keys starting with `PAYMENT_RECEIPT_PREFIX`. Others are skipped, counted in a new `skipped` field, and logged once each with the id only. Test: a `private/imports/...` key is neither deleted nor cleared.
- **M2:** a run with storage failures logs one summary warning `{ failed, firstError }`; `firstError` is name, code and message with receipt keys masked, cut to 200 characters. Test: 2 failing rows give one summary with the reason visible and neither key in it.
- **M3:** `renderAccountNotice` takes a discriminated selector `{kind, status}`; CLAIM has APPROVED/REJECTED only, REGISTRATION also EXPIRED, and `COPY` is nested to match. The cast is gone, so an unknown pair fails typecheck; a runtime guard also throws. Existing test calls were converted.
- **M4:** the refund line needs `paidAt` set and `refundedAt` NULL (processor selects `refundedAt`). Test: paid and refunded rejection gets no refund line; the en refund line is tested too.
- **M6:** the race test polls `pg_stat_activity` (`wait_event_type = 'Lock'` on a Registration UPDATE) before releasing the confirm, with no sleep. Sweep-test events now end in 2040, so the retention file's fixed 2031 clock never touches them, and the retention "second run" check uses a delete spy on its own keys instead of the global count. EXPIRED and the refund line were added to the template tests, en included. New compare-and-set test: the key changes between the object delete and the clear, and the columns keep the new key.
- **M7:** the redrive window object is built once and reused for claims and registrations.

**Deviations:** `registration-payment-expiry.test.ts` is now 227 lines (test file over the 200-line guideline; not split because the DB catalog setup is shared by every case). Not changed, as instructed: M5 (docs) and the 30-day bound for REFUND_NEEDED receipts.

**Status:** DONE

**Suggested commit message:** `feat(worker): auto-cancel unpaid registrations before the event ends, expiry and refund notices, receipt retention`

### Test file split, revised (supersedes the lock below)

The races file is merged back into `registration-payment-expiry.test.ts` (108 lines, all 6 cases, every assertion unchanged). The mkdir lock and stale-timeout code are removed from `registration-payment-expiry.fixtures.ts` (152 lines); only the fixture extraction stays. A single file runs its cases in sequence and no other file calls the sweep, so no lock is needed. Result: typecheck and lint clean; phase files 9 files / 59 tests; full worker suite 21 files / 127 tests, run twice (127 both times). DB target `localhost:5433/kamito_tt_w1p23d_test`.

### Test file split (line limit), superseded

`registration-payment-expiry.test.ts` (227 lines) is split with no assertion changed:
- `public-mail/registration-payment-expiry.fixtures.ts` (177 lines): the DB catalog setup and teardown, `registration`, `endedSubEvent`, the lock-wait poll, `state`, `noticeJob`, `expireAudits`.
- `registration-payment-expiry.test.ts` (53 lines): the core sweep case and the failed-enqueue case.
- `registration-payment-expiry-races.test.ts` (65 lines): the lock race, ended-yesterday, ends-today and the retention sequence.

The sweep cancels every due row in the database, so two files running in parallel could cancel each other's rows. The fixture takes a cross-process lock (an atomic `mkdir` in the OS temp dir, with a stale-lock timeout) in `setup` and releases it in `teardown`, so the two files never overlap. The lock directory is gone after a run.

Result: typecheck and lint clean. Phase files: 10 files, 59 tests. Full worker suite: 22 files, 127 tests, run twice (127 both times). Both run against `localhost:5433/kamito_tt_w1p23d_test`.
