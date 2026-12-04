# Phase 39 storage privacy and data lifecycle (safe parts) - implementation report

Branch `w8/p39` (from `w8/p36a`), worktree F:/wtt-wt/p39. DB `kamito_tt_w1p39_test`, Redis 15. Local storage only; no real bucket touched.

## Delivered
1. **Orphan receipt cleanup.** `ObjectStorage.list(prefix, {limit,startAfter})` (local + S3; prefix must end `/`). Worker `sweepOrphanReceipts` (media cleanup job): per `<registration id>/` folder delete every object the row does not name, or all when the row is gone; grace 1 h; non-UUID folders skipped; read-only on DB; failures counted, registration state never mutated; resumable cursor (500 keys/run). Proof of no neighbour deletion: `abc/` vs `abc1/` tests in local-storage list, sweep (spy asserts every deleted key under `<id>/`), S3 list mock.
2. **Fail-fast receipt e2e setup.** `assertReceiptStorageConfigured` first thing in the `pay` fixture (same rule as API `hasPrivateStorage`), clear setup error; unit test. Split: bank-lock helpers -> `registration-payment-bank.ts`, photo helpers -> `receipt-photo-helpers.ts`; spec 199, world 111 lines. Gate should use `STORAGE_DRIVER=local`.
3. **Upload timeout.** 3.5 s storage budget (put + read-back) < 5 s client; over budget: 503 `SERVICE_UNAVAILABLE` (new vi/en copy), no `receiptKey` written, late object deleted once the slow write settles. Slow-storage API spec.
4. **Private imports.** `moveObjects` library + tested local rehearsal (copy, size+SHA-256 verify, privacy hook, remove source only after verification, resume, rollback, failed keys kept). Rehearsal passed, so routing change shipped **opt-in** `S3_IMPORTS_PRIVATE` (default false, boot error without a distinct private bucket). `scripts/move-private-imports.mjs` (dry-run default; `--apply`, `--remove-source`, `--rollback`; anonymous HEAD privacy check). Runbook in `docs/deployment-guide.md` (copy first, drain, move, flip flag, rollback). Key unchanged, so no DB pointer rewrite; the flag is the pointer.

## Deferred (not implemented, by instruction)
Retention purge of never-decided PENDING registrations and NEW_PROFILE partner/claimant birth date/gender: owner has not chosen a duration or time origin. No job, no migration, no tests. Recorded in the phase file, `docs/registration-payments.md`, and deployment-guide open item 28.

## Files
Shared: `object-storage/{object-storage,local-object-storage,s3-object-storage,create-object-storage,move-objects,index}.ts` (+tests), `media/{media-contract,storage-env}.ts` (+`storage-env.test.ts`). Worker: `processors/payment-receipt-orphan-sweep.ts` (+test), `payment-receipt-test-world.ts` (new shared helper), `payment-receipt-retention.{ts,test.ts}`, `media-worker.ts`. API: `registration-receipt.service.ts`, `receipt-storage-deadline.ts`, `imports.service.ts` (prefix constant), `public-account-registration-receipt-slow-storage.e2e-spec.ts`, `playwright/full-ui-worker-harness.ts` (new env field). Client: i18n en/vi, e2e support (guard, bank, photo helpers, world), spec import, unit test. Ops: `docker-compose.yml`, `.env.example`, `scripts/move-private-imports.mjs`, docs.

## Checks
Shared 333 tests (44 files), worker 135 (22), client unit 374 + 8 skipped, API receipt/import/media-import/payment/health specs 111 (15 files, includes the new slow-storage spec); typecheck api/worker/client/admin/shared clean; eslint api/worker clean; invisible-char scan clean (32 files); no touched file over 199 lines. Client receipt e2e not run.

## Unresolved questions
- Retention duration and time origin for undecided PENDING / NEW_PROFILE data (owner).
- When to run the S3 move on staging, and whether the private bucket policy is verified there.
- Client receipt e2e not run locally (full stack and ports shared with other agents): gap.
