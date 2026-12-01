# P23a payment schema, contracts, VietQR - implementation report

Worktree F:\wtt-wt\p23a (branch w4/p23a, base faf75d6). Not committed. Env: test-results/261130-w1-p23a/test.env; DB target printed before every migrate/e2e run: `localhost:5433/kamito_tt_w1p23a_test`.

## What was done
- Prisma: enum `RegistrationCancelReason`, 11 Registration columns + `@@index([status, paymentDueAt])`, `Event.paymentDeadlineHours`, `SubEvent.entryFeeVnd`. Migration `20261201120000_add_registration_payments` (diff output + 8 hand-written CHECKs). Diff had no DROP (partial indexes untouched); `grep -ci drop` = 0. Applied to `_test`; `migrate status` clean; `migrate diff --exit-code` = no difference.
- Shared: `registration-payment.ts`, `vietqr-payload.ts`, `payment-settings.ts` (+ tests), registry spread, group `payments` last, views/contracts/index, `PRIVATE_PREFIX` + `receiptKeyFor`, `hasPrivateStorage`, S3 routing of `private/` to the incoming bucket.
- API compile-through: 5 new visitor error codes, context (`feeVnd`, `paymentDeadlineHours`), public view selects payment columns + `payment: null` + `cancelReason`, admin view `payment: null` + `cancelReason`. Client fixture `feeVnd: 0`.
- Test support: `registration-payment-fixtures.ts` (configureBankAccount, setSubEventFee, randomPaymentCode, createAwaitingRegistration, markPaid, attachReceipt) and foundation e2e spec.

## F tests: red before, green after
Red on unmodified worktree (tests only, source at HEAD):
- shared: `vietqr-payload.test.ts`, `registration-payment.test.ts`, `payment-settings.test.ts` suites fail to load (modules missing): 3 files red; `s3-object-storage.test.ts`: 2 new tests red (`private/x` goes to `main`; `PRIVATE_PREFIX` undefined), 2 old tests pass.
- e2e `registration-payment-foundation`: 15/15 red (e.g. "expected [Function] to throw error matching /check constraint/i but got 'Invalid prisma().registration.create...'", no columns).
Green after: shared 34 files / 222 tests pass (new: ~50 incl. golden vector, CRC `29B1`, TLV lengths, 11 bad-input cases, 12 state rows, code and format cases, settings, S3). e2e foundation 15/15 pass.

## Checks (all with p23a env)
- `migrate deploy` ok; `@kamito/db` + `@kamito/shared` build ok.
- shared test 222 pass, typecheck ok. shared has NO `lint` script (turbo skips it); nothing to run.
- api typecheck ok. api lint: 1 PRE-EXISTING error, `apps/api/test/playwright/ranking-publish.seed.ts:92 no-useless-assignment` (verified identical on stashed HEAD; file not owned by 23a, left untouched). My files lint clean.
- Regression e2e (foundation + public-account-registrations, admin-registrations, admin-registrations-concurrency, online-registration-cross-flow, account-link-constraints, player-merge-account-links, app-settings-get-many, cache-tags-coverage, permission-coverage, settings-replica-consistency): 11 files / 79 tests pass.
- client typecheck, admin typecheck, worker typecheck, db typecheck ok; client/admin/worker lint ok; client `registration-form-state` unit 5 pass.

## Deviations
1. Check block used test-results/261128-public-account/test.env; replaced by p23a env per lead.
2. Fresh worktree needed `pnpm --filter` builds of shared, db, competition-engine, ranking-engine, ui-tokens (dist is git-ignored) before e2e/typecheck of client/admin; no source change.
3. `migrate diff` flags in Prisma 7: `--from-config-datasource --to-schema prisma/schema` (phase text used the older flag names).
4. `hasPrivateStorage` lives in `media/storage-env.ts` (needs `StorageEnv`); `PRIVATE_PREFIX`/`receiptKeyFor` in `media-contract.ts`. Their unit tests sit in `s3-object-storage.test.ts` (an owned file) since `media/*.test.ts` is not owned.
5. `prisma format` was NOT used (it reformats 7 files incl. unowned); fields aligned by hand.
6. Bank list: 12 BINs written from known NAPAS values (970436, 970415, 970418, 970405, 970407, 970422, 970416, 970432, 970423, 970403, 970437, 970441); not re-verified against the SBV list online.
7. Content rule in the QR builder: 1-25 chars of `[A-Za-z0-9 ]`; amount 1..9,999,999,999,999 (13-digit EMVCo limit); `registrationPaymentActionBody` and error codes exactly as spec.

## Rollback SQL (13 columns, 1 type, 8 CHECKs, 2 indexes)
```sql
ALTER TABLE "Registration" DROP CONSTRAINT "Registration_cancel_reason_check", DROP CONSTRAINT "Registration_receipt_check",
  DROP CONSTRAINT "Registration_refund_check", DROP CONSTRAINT "Registration_paid_by_check",
  DROP CONSTRAINT "Registration_payment_shape_check", DROP CONSTRAINT "Registration_fee_check";
ALTER TABLE "SubEvent" DROP CONSTRAINT "SubEvent_entry_fee_check";
ALTER TABLE "Event" DROP CONSTRAINT "Event_payment_deadline_check";
DROP INDEX "Registration_status_paymentDueAt_idx"; DROP INDEX "Registration_paymentCode_key";
ALTER TABLE "Registration" DROP COLUMN "cancelReason", DROP COLUMN "feeVnd", DROP COLUMN "paidAt", DROP COLUMN "paidById",
  DROP COLUMN "paymentCode", DROP COLUMN "paymentDueAt", DROP COLUMN "receiptKey", DROP COLUMN "receiptMime",
  DROP COLUMN "receiptUploadedAt", DROP COLUMN "refundedAt", DROP COLUMN "refundedById";
ALTER TABLE "SubEvent" DROP COLUMN "entryFeeVnd";
ALTER TABLE "Event" DROP COLUMN "paymentDeadlineHours";
DROP TYPE "RegistrationCancelReason";
-- plus: DELETE FROM "_prisma_migrations" WHERE migration_name = '20261201120000_add_registration_payments';
```

## Unresolved questions
1. Tag 01 `12` vs `11` and amount lock: owner scan test with 3 bank apps (golden vector unscanned).
2. BIN list freshness (needs owner/SBV check).
3. Pre-existing lint error in `ranking-publish.seed.ts` blocks "api lint green"; which phase should fix it?

## Review fixes (after code-reviewer-261201-p23a-payment-foundation.md)
Tests were written first and run against the unfixed source (shared red 7 of 55 in the 4 touched files; e2e red 1 of 17), then the fixes were applied.

| Item | Change | Evidence |
|---|---|---|
| I1 (a) | `PRIVATE_PREFIX` replaced by `PAYMENT_RECEIPT_PREFIX = 'private/payment-receipts/'` (used by `receiptKeyFor`). S3 driver: `incoming/` and receipt prefix -> `S3_INCOMING_BUCKET`; `private/imports/` and `public/` -> main. Receipt key with no private bucket throws in put/get/stat/delete before any S3 call. | 3 new S3 tests red (routing, fail-closed, prefix) then green |
| M1 | `hasPrivateStorage` needs `S3_INCOMING_BUCKET` set and different from `S3_BUCKET` (local stays true); `S3_BUCKET` added to the Pick | test red then green |
| M2 | `crc16CcittFalse` loops `charCodeAt`, RangeError above 0x7F, no Buffer | test red then green |
| M3 | e2e: constraint name asserted in every CHECK case; half-set refund both ways; random codes everywhere; last test self-contained (own row, explicit `toEqual` on filtered rows instead of `find(...)!`); comment fixed | constraint-name cases passed immediately (they were already correct) |
| M4 | holder-name `refine` rejects C0/C1 (incl. NUL) and bidi controls | unit red then green; e2e NUL PUT: 500 (P2039) before, 422 after |
| Low | `formatVnd` uses U+00A0 before the unit (vi and en); tests updated | red then green |

Results after fixes (p23a env, DB target printed `.../kamito_tt_w1p23a_test`): shared 34 files / 226 tests pass; foundation e2e 17/17; regression list 11 files / 81 tests pass; typecheck shared, api, client, admin, worker ok; worker/admin/client lint ok; api lint only the known `ranking-publish.seed.ts:92` error (fixed on main in 224950b, ignored per lead). Shared has no eslint, so the new `eslint-disable-next-line no-control-regex` comment (copied from the admin contract pattern) was not linted locally.
Note: no caller of `hasPrivateStorage`/`PRIVATE_PREFIX` existed outside shared, so no other file changed.
