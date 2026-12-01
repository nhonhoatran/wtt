# P23d review: payment expiry sweep, notices, receipt retention

Worktree `F:\wtt-wt\p23d` (w4/p23d, base 66accb9). The changes are uncommitted: 5 modified files and 5 new files, all under `apps/worker/src`. Nothing outside the phase's ownership was touched: `packages/**`, `apps/api/**`, `docs/**` and `account-notice-processor.test.ts` are all clean.

## Verdict

**approve-with-fixes**

- 0 Critical.
- 1 Important: receipt retention re-arms the expiry sweep. Fix it before merge; the fix is about one line plus one test.
- 7 Minor.

The sweep, the notices, the redrive and the scheduler work as specified. I proved the core race-safety claim from the emitted SQL.

## What I ran and what I only read

**Ran.** Before every run I printed the DB target (`localhost:5433/kamito_tt_w1p23d_test`) and checked that the name ends in `_test`.
- Worker typecheck and lint: both clean.
- `vitest run src/public-mail src/processors/payment-receipt-retention.test.ts`: 9 files, 50 tests, all pass.
- Full worker suite: 21 files, 118 tests, all pass.
- A scratch probe that runs the real `expireUnpaidRegistrations` and `cleanupExpiredReceipts` with Prisma's query log, against the p23d `_test` DB. It lives in the scratchpad, not the worktree, and it removed the rows it created. It reproduced I1 and captured the SQL quoted below.
- The sweep test and the retention test files run together 10 times: 10 of 10 passed. This was to probe M6b.

**Only read.**
- I did not check that the F tests are red on HEAD by running them. I reasoned it instead:
  - The sweep and retention modules do not exist on HEAD.
  - On HEAD, the processor marks every CANCELLED row `skipped-stale`, the templates have no refund line, and the redrive skips CANCELLED rows.
- I judged that the tests would catch a wrong implementation:
  - The race test catches an UPDATE that does not repeat the predicate.
  - The receipt row catches a sweep without the Q1 A guard.
  - The storage-throw test catches clearing the columns before deleting the object.
- BullMQ 6.5.1 scheduler internals (`job-scheduler.js`).
- The P23b and P23c specs, for how their flows interact with the sweep.

## Critical

None.

## Important

### I1. Receipt retention re-arms the expiry sweep: an undecided registration with a receipt gets auto-cancelled and mailed "fee not received", after its payment evidence is deleted

**Where.**
- `apps/worker/src/processors/payment-receipt-retention.ts:31-35`: the selection has no status filter.
- `apps/worker/src/public-mail/registration-payment-expiry.ts:31-37`: the only receipt guard is `receiptUploadedAt: null`.

**Failure scenario.**
1. A visitor pays and uploads a receipt before the deadline. Under Q1 A the row stays PENDING/AWAITING.
2. BTC never confirms or rejects it, for example because it was a late entry they overlooked.
3. The event ends.
4. At 00:00 UTC on day 31 after `endDate`, the media cleanup deletes the object and sets `receiptKey`, `receiptMime` and `receiptUploadedAt` to NULL.
5. Within 5 minutes the sweep's predicate matches the row: PENDING, `feeVnd > 0`, `paidAt` NULL, `receiptUploadedAt` NULL, due passed.
6. The sweep sets the row to `CANCELLED/PAYMENT_EXPIRED` and writes a SYSTEM `registration.expire` audit.
7. A month after the event it mails "Ban tổ chức chưa nhận được lệ phí đúng hạn… Bạn có thể đăng ký lại…".

The row now derives `UNPAID` ("Hết hạn"), not anything that says money may be owed. The receipt, the only proof of payment, is already gone, and the audit says the system cancelled for non-payment.

**Reproduced.** I ran the real functions on the `_test` DB, with the event ended 40 days ago:

| Step | Result | Row afterwards |
|---|---|---|
| Sweep, receipt present | `{scanned:0, expired:0}` | PENDING |
| Retention | `{cleared:1, failed:0}` | receipt columns NULL, object gone |
| Sweep again | `{scanned:1, expired:1, notified:1}` | CANCELLED/PAYMENT_EXPIRED |

After the last step there was 1 `registration.expire` audit, and the job `pnotice-registration-<id>` was queued.

**Fix (recommended, smallest).** Retention keeps the receipts of AWAITING rows. Add this to the `where` at `:32`:

```ts
NOT: { status: 'PENDING', paidAt: null },
```

- These receipts stay until BTC confirms, BTC rejects or the visitor cancels; the next run then clears them.
- A PENDING row that is already paid (state PAID) can still be cleared safely, because `paidAt` keeps it out of the sweep.
- Add a test: an AWAITING row with a receipt, event ended 31 days ago. After retention and then the sweep, it is still PENDING with its receipt.
- Trade-off: the success criterion "Receipts do not outlive the event by more than 30 days" no longer holds for undecided receipt rows. This needs the lead's (or user's) sign-off and a line in the docs after L.

**Alternative, if the 30-day bound must hold for every row.** The sweep only expires rows of events that have not ended. Add `subEvent: { event: { endDate: { gte: todayUtc } } }` to `due`, so it is used by both the `findMany` and `updateManyAndReturn`. The receipt still goes, but there is no wrong cancel and no wrong mail. The row stays AWAITING without its evidence.

## Minor

### M1. Retention deletes whatever key the column holds, with no prefix check (`payment-receipt-retention.ts:40`)

The question was whether retention can touch import workbooks or `public/`. Today it cannot, but only because P23b is the only writer and builds keys with `receiptKeyFor`. No DB CHECK enforces the prefix.

**Scenario.** A future writer bug stores `public/…` or `private/imports/<id>.xlsx` in `receiptKey`. The S3 driver then routes the delete to that object's bucket, and the delete removes a public variant or an import workbook.

**Fix.** Guard before the delete:

```ts
if (!receiptKey.startsWith(PAYMENT_RECEIPT_PREFIX)) { result.failed++; warn({ id }, 'unexpected receipt key'); continue; }
```

### M2. A storage misconfiguration floods the warn log, and the same 200 rows are retried every run (`payment-receipt-retention.ts:31-50`)

**Scenario.** Receipts exist, but the worker runs `STORAGE_DRIVER=s3` without `S3_INCOMING_BUCKET`, for example because its env drifted from the API's.
- `bucketFor` throws for every row, so every run (every 15 min) logs 200 `warn` lines.
- Each line carries only `{ type: 'Error' }`, because `safeErrorSummary` drops the message, so ops cannot see why.
- Prisma adds an implicit `ORDER BY id` (seen in the SQL), so each run retries the same 200 rows.

It never crash-loops, so the spec is met.

**Fix.**
- Stop the batch after N consecutive failures and log one summary with a stable reason, or check `hasPrivateStorage(env)` once in `media-worker.ts`.
- Docs after L: the worker needs the **same** `S3_INCOMING_BUCKET` as the API. If the two values differ, `DeleteObject` on a missing key succeeds: the columns are cleared and the object stays in the other bucket forever.

### M3. A type cast hides an impossible template key (`account-notice-templates.ts:5,97`)

`` `${kind}_${status}` as NoticeKey `` accepts `CLAIM_EXPIRED`. For that key `copy` is `undefined`, so `copy.intro` throws a TypeError.

This is unreachable today, because `noticeStatus` (`account-notice-processor.ts:56-59`) only returns EXPIRED for REGISTRATION. A future caller would only find out at runtime.

**Fix.** Make the combination impossible to compile, for example with an overload `(kind: 'CLAIM', status: 'APPROVED' | 'REJECTED', …)`, or add a runtime guard that throws a clear error.

### M4. The refund line can promise a refund that is already done (`account-notice-processor.ts:86`)

`refund: paidAt != null`.

**Scenario.** A rejection mail is delivered late by the redrive (up to 7 days), after BTC has already marked the refund. The mail still says "BTC sẽ liên hệ để hoàn tiền".

The spec says `paidAt` only, so this is optional. **Fix:** also select `refundedAt` and use `paidAt != null && refundedAt == null`.

### M5. A deadlock with player merge is possible but heals itself (`registration-payment-expiry.ts:48-52`)

- The multi-row UPDATE locks rows in plan order: by primary key, by the `(status, paymentDueAt)` index, or in physical order.
- Merge locks every registration of both players with `ORDER BY "id" FOR UPDATE` (`player-merge-account-links.ts:21`).
- If a player has 2 or more due unpaid rows at the moment of a merge, Postgres raises 40P01 and aborts one side:
  - If the sweep is aborted, the next run retries in 5 minutes.
  - If the merge is aborted, the API returns the retryable-conflict error (`db-error-map.ts:47-50`).

The probability is very low. **Fix:** none needed now. After L, add a line to `online-registration.md`: "the sweep takes only step-5 locks, several rows per statement".

### M6. Test robustness

- **a. The race test does not prove the sweep actually waited.** `registration-payment-expiry.test.ts:128-148` sleeps 500 ms. Before `release()`, poll `pg_stat_activity` for `wait_event_type = 'Lock'`.
- **b. Latent coupling between the two new test files.** 0 failures in 10 paired runs.
  - The retention test's fixed `NOW` of 2031-06-15 (`payment-receipt-retention.test.ts:27`) makes the sweep test's receipt row eligible: its event ends 2030-01-12 (`registration-payment-expiry.test.ts:68,100`).
  - If a retention run lands between the sweep test's two sweeps, `again.expired` (`:124`) becomes 1. Likewise, the retention test's own second run (`cleared: 0`, `:110`) can become 1.
  - **Fix:** assert per-row state rather than global counts, or give the sweep test's event an end date after the retention test's `NOW`.
- **c. The EXPIRED and refund copy is only asserted in vi.** It is checked through the processor only. The loop in `account-notice-templates.test.ts:24` still covers only APPROVED/REJECTED. **Fix:** add REGISTRATION_EXPIRED to that loop and assert the en refund line.
- **d. No test covers the retention compare-and-set.** Optional: a case where the receipt is replaced between the select and the update.

### M7. Duplicated window object (`account-notice-redrive.ts:31-36`)

The claim `where.reviewedAt` and `window` build the same object twice. **Fix:** build `window` first and use it in both.

## Focus checks: verified

### Sweep

- **Single statement with the full predicate.** The query log shows one statement:

  ```sql
  UPDATE "Registration" SET status, cancelReason, cancelledAt, updatedAt
  WHERE status = PENDING AND feeVnd > 0 AND paidAt IS NULL AND receiptUploadedAt IS NULL
    AND paymentDueAt < $now AND id IN (…)
  RETURNING id
  ```

  It is followed by the `AuditLog` INSERT and then COMMIT.
- **Concurrent writes under READ COMMITTED.** `prisma-client-factory.ts` sets no isolation override, so the transaction is READ COMMITTED. A concurrent confirm, reject, cancel or receipt upload leads to "wait, re-check, skip". The race test covers a confirm committed while the sweep waits.
- **The reverse order.** If the sweep commits first, P23b and P23c lock the row, re-check that it is PENDING, and answer 409.
- **Duplicate runs and several instances.**
  - A duplicate run updates 0 rows. The test proves this, and a sweep running at the same time blocks and then skips.
  - In BullMQ 6.5.1, `every` slots align to multiples of the interval, and one scheduler id gives one job per slot across instances.
  - A restart may add one immediate run, which is idempotent.
- **Lock order.** The sweep takes only Registration row locks (step 5). The `AuditLog` insert has no FK. The documented order is unchanged, apart from M5.

### Notices

- **Template choice.** EXPIRED is used only for REGISTRATION + CANCELLED + PAYMENT_EXPIRED. A visitor's own cancel ends `skipped-stale` and is never mailed.
- **Refund line.** It appears only for a paid REJECTED row.
- **`notifiedAt`.** It is set after the send with a compare-and-set, as before.
- **Redrive.** The OR query matches the spec, and claims are unchanged.
- **Copy and safety.**
  - The vi/en subject, intro, CTA and refund line match the spec word for word.
  - All HTML is escaped.
  - There is no amount, account or receipt in any mail.

### Retention

- **Cutoff.** `Date.UTC(today) − 30 d` is compared with `endDate`, which is `@db.Date`. The SQL parameter was `2026-11-01T00:00Z` on 2026-12-01.
  - Rows are cleared at 00:00 UTC on day 31 after `endDate`, which is 07:00 in Asia/Ho_Chi_Minh.
  - For UTC+ timezones it never clears early. At most it clears about 7 hours past 30 full days, which matches the spec's "today(UTC) − 30 days".
- **Object first, then the columns.** The compare-and-set SQL is `WHERE id = $ AND receiptKey = $`.
- **Missing object.** `rm --force` (local) or a successful S3 delete means the columns are still cleared.
- **Storage throw.** It is counted as a failure and logged with the id and the error type only. Nothing crash-loops.

### Scheduler

- It follows the same pattern and options as the redrive (20/100).
- **Redis down at boot.** It blocks on the same awaited `upsertJobScheduler` as the existing schedulers; the media worker, which starts first, already blocks there. No new failure mode.

### Standards

- The largest file is 157 lines.
- Logs carry ids and counts only.
- Errors are handled: a failed enqueue or a failed row is counted, and DB errors fail the job, which the next run retries.

## Implementer deviations: all accepted

1. **Retention tests use `LocalObjectStorage` on a temp dir.** Accepted: more hermetic. The test.env uses S3 without a private bucket.
2. **The S3 throw is simulated by an injected storage.** Accepted: the driver's throw is unit-tested in `packages/shared` (`s3-object-storage.test.ts`), and the handling in retention is generic.
3. **The redrive orders by `createdAt`.** Accepted:
   - Order only matters when more than 100 rows qualify.
   - Both orders put the oldest rows first.
   - Expired rows have no `reviewedAt`.
   - The `(status, createdAt)` index exists.
4. **The notice tests capture `sendMail`.** Accepted: what is new here is the template choice, and the transport is still covered by the Mailpit-backed processor test. Optional: one Mailpit assertion for the EXPIRED subject would match the folder's convention.

There is one deviation the implementer did not list. The signature is `cleanupExpiredReceipts({ …, now?: () => Date })` and it returns `{ cleared, failed }`, instead of `(deps, now)` returning a count. I accept it: it follows `cleanupExpiredIntents(deps)` / `deps.now`.

## Recommended actions

1. **Before merge:** I1. Use the retention `NOT { PENDING, paidAt: null }` fix plus its test, or the alternative if the 30-day bound must hold. The lead or user chooses.
2. **Recommended alongside I1:** the M1 prefix guard (one line).
3. **Follow-up, can go after merge:** M2 log flood, M3 typing, M6a–c tests. The docs notes from M2 and M5 belong in the docs pass after L.

## Unresolved questions

1. I1 policy: keep the receipts of undecided rows beyond 30 days (recommended), or keep the 30-day bound and stop the sweep for events that have ended?
2. Should REFUND_NEEDED rows (paid, rejected or cancelled, not yet refunded) keep their receipt until the refund is done? A transfer screenshot often shows the payer's source account, which BTC needs for the refund. The spec accepted this risk as L×M, so I am only flagging it.
3. The EXPIRED mail has no "if you already paid, contact BTC" line. A payer whose transfer BTC did not confirm in time reads "fee not received". The copy is binding per spec, so this is a question for product.

**Status:** DONE_WITH_CONCERNS
**Summary:** The implementation matches the spec, typecheck and lint are clean, and all 118 worker tests pass. A probe reproduced one cross-job bug (I1): retention clears the receipt guard, and the sweep then auto-cancels an undecided registration whose payer had uploaded a receipt.
**Concerns:** I1 needs a small fix and a policy nod before merge. The Minors are optional or follow-ups.
