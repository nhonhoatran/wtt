# Code review: P39 storage privacy (commit 4fc11a8, branch w8/p39)

Scope: 38 files, about 1.1k lines added. Covers the orphan receipt sweep, `ObjectStorage.list` (local and S3), the 3.5 s receipt storage budget, the opt-in `S3_IMPORTS_PRIVATE` setting, `moveObjects`, the move script, the runbook, and the e2e guard and file split.

Checks I ran myself:
- Worker suite on `kamito_tt_w1p39_test`: 22 files, 135 tests, all pass.
- API receipt specs, including the new slow-storage spec: 4 files, 13 tests, all pass.
- Shared object-storage and storage-env tests: 24 tests, all pass.
- Client guard unit test: 2 tests, both pass.
- Worker `tsc --noEmit`: clean.

## Critical
None. **No path deletes an object that a live registration row points to.** Reasons:
- `registration-receipt.service.ts:67` is the only place that writes `receiptKey`, and it always writes a fresh key (`receiptKeyFor(id, randomUUID())`).
- The sweep deletes only keys that are older than 1 h, sit under `<prefix><uuid>/`, and are not equal to the row's current `receiptKey`. It reads the row after listing.
- An old object can never become the current key later, because uploads only ever set brand-new keys. So reading the row after listing has no race.
- Prefix boundaries hold: `assertSafePrefix` requires a trailing `/`, S3 `startsWith` filters the listing, and `abc/` does not match `abc1/`. Tests cover all three.
- Errors fail closed: a listing error, a database error or a delete error is counted as a failure and nothing is deleted for that folder.

## Important
1. **A missing row means "delete everything", which is risky for payment evidence** (`payment-receipt-orphan-sweep.ts:80-84`).
   - If the worker is pointed at the wrong or empty database, or runs after a database restore or rollback drill (for example `scripts/rehearse-w7-rollback.mjs`), every receipt folder without a row is wiped after 1 h.
   - Admin event deletes and account deletes that cascade do the same.
   - Those transfer receipts are the only evidence for reconciling payments made after the snapshot, and the delete cannot be undone.
   - Fix:
     - Give the row-gone case its own much longer grace, for example 7 days or a `RECEIPT_ORPHAN_ROW_GONE_GRACE_MS` setting. Keep 1 h for siblings of a live row.
     - Add a circuit breaker: if more than N folders (for example 20) or more than 50% of the UUID folders in a run have no row, skip all row-gone deletes and warn.
     - Optionally add a kill switch setting.
2. **The runbook order leaves a window where imports break and files can be stranded in the public bucket** (`docs/deployment-guide.md:315-318`).
   - Step 4 (`--apply --remove-source`) deletes the main-bucket copies while the API and worker still run with `S3_IMPORTS_PRIVATE=false`.
   - Until step 5 restarts them, `VALIDATED` jobs fail on commit with FILE_DELETED (`imports.service.ts:127`, `import-commit-processor.ts:18`), even though step 3 says they are safe.
   - Any upload in that window, or during a rolling restart, lands in the public main bucket after the `found: 0` check. Cleanup then never removes it, because cleanup only looks in the private bucket once the setting is on.
   - The drain step is only documented; nothing enforces it.
   - Fix the order to: copy (`--apply`), drain, copy again, turn the setting on and restart the API and worker together, then `--apply --remove-source`, then a dry run that must show `found: 0`. Re-run if it does not.
   - Make rollback mirror this: `--rollback --apply` first, then set the setting back to false and restart, then `--rollback --apply --remove-source`.
   - Enforce it in the script: refuse a forward `--remove-source` unless `S3_IMPORTS_PRIVATE=true` is in the environment, and refuse a rollback `--remove-source` unless it is false.
3. **The privacy check passes when the anonymous read returns 404** (`scripts/move-private-imports.mjs:43`).
   - The object was just verified to exist at the destination, so an anonymous 404 means the check URL is wrong (virtual-host vs path-style address, or a custom domain), not that the bucket is private.
   - The check also cannot see public access through a CDN or R2 `r2.dev` or custom domain.
   - It is also the last safety check before the source is deleted.
   - Fix: accept only 401 or 403 and treat 404 and anything else as a failure. Document that public access through a CDN or custom domain must be checked by hand.
4. **Nothing proves at runtime that source and destination are different buckets** (`move-private-imports.mjs`).
   - Routing depends on `importsPrivate`, and the script loads `packages/shared/dist`, which can be stale.
   - If both storages ended up resolving to the main bucket, every key would show as "alreadyThere", the privacy check would pass on a 404, and the remove step would delete the only copy.
   - Fix: before any `--remove-source`, write a canary through `privateBucket` (for example `private/imports/.move-canary-<uuid>`), assert `mainBucket.stat()` returns null for it, then delete it. Abort otherwise.
5. **A missing S3 `LastModified` is treated as epoch, so the object counts as "very old"** (`s3-object-storage.ts:101`).
   - This default fails open on a delete path. The new mock test even returns items without `LastModified`.
   - Fix: skip the item, or use `new Date()` so it falls inside the grace period.

## Minor
1. The cursor can skip a folder (`orphan-sweep.ts:68-70`).
   - Keys with no folder all go into the `''` group, which is not contiguous in the listing.
   - The Map's insertion order is not the sort order, so `handled.at(-1)` can be later than the first key of the dropped folder. That folder is then skipped until the next full pass.
   - This only causes under-deletion. Fix: set `next` to the page key just before the dropped folder's first key.
2. The sweep runs one `findUnique` per folder, up to 500 per run (N+1). Use one `findMany({ where: { id: { in: ids } } })`.
3. `S3Client` has no `requestTimeout` (`s3-object-storage.ts:48`). After the 503 deadline, a hung PUT keeps its promise and request stream alive until the OS socket times out, so each attempt leaks during a storage outage.
   - Set `requestHandler: { requestTimeout, connectionTimeout }`, for example 30 s and 5 s.
   - The handling itself is otherwise correct: `discard` swallows errors, so there is no unhandled rejection, and nothing is written to the database when the budget is exceeded.
4. The 3.5 s budget does not cover the database swap or `paymentContext.load` and `assertUploadable`. If storage takes about 3.4 s and the transaction is slow, the client can time out at 5 s while the server commits.
   - Nothing goes missing, and a retry replaces the receipt. Just note it in the docs.
5. `media-contract.ts:35` has two stacked doc comments. The receipt comment is now detached from `PAYMENT_RECEIPT_PREFIX` and still says "imports stay in the main bucket". Move it and update it.
6. The docs should list `s3:ListBucket` on `S3_INCOMING_BUCKET` as required for the sweep (in the `S3_ACCESS_KEY_ID` row). Without it, the sweep logs a warning every 15 minutes.
7. If the main bucket has versioning, `--remove-source` only adds a delete marker, and old versions may still be publicly readable. Add a runbook note: check versioning and purge non-current versions.
8. The script reads `S3_FORCE_PATH_STYLE !== 'false'`, which is looser than the API's `booleanString` (for example `0` or `no`). Small risk of a mismatch.
9. The e2e guard checks the test runner's environment. With `reuseExistingServer`, the already-running API may have a different environment. Low risk.
10. `registration-payment.spec.ts`: two `const` declarations were merged onto one line just to stay under the line limit. Purely cosmetic.

## Focus answers
- (2) Upload timeout:
  - No receipt is accepted without its object.
  - The late object is deleted once its write settles, and that delete is tested end to end with real Postgres and local storage.
  - The timer is `unref`'d and the promise has its rejection handled.
  - The vi/en copy reads consistently with its neighbours.
- (3) Boot validation is correct: turning the setting on without a separate private bucket refuses to start, and API and worker share the same refine. Default off is safe.
  - The move library checks size and SHA-256 before deleting, can resume (cursor by key), and its rollback is symmetric.
  - The runbook order is only documented, not enforced; see Important 2.
  - With the setting off, import workbooks are still in the public bucket. That is known and documented.
- (4) The guard follows the API's `hasPrivateStorage` rule. An unset driver counts as s3, matching the API default.
- (5) The `full-ui-worker-harness.ts` edit is required because `StorageEnv` now has `S3_IMPORTS_PRIVATE` as a required field. It is fine.
- (6) The sweep specs use real Postgres and real local storage, with real file modification times set through `utimes`. The neighbour, failure-and-retry, idempotent and paging cases are proven.
  - Not covered:
    - the row-gone safety limit (missing)
    - a missing `LastModified`
    - the S3 sweep against a real bucket

## Unresolved questions
- What grace period does the owner want before receipts of a deleted registration are removed? This is payment evidence after an event delete or a database restore.
- Is the main bucket versioned in production or staging?
- Is any bucket fronted by a CDN or custom domain? This decides whether the anonymous check is meaningful.

**Status:** DONE_WITH_CONCERNS
**Verdict:** OK to merge with the setting off. Before the sweep runs in production, fix Important 1 and 5, which protect against irreversible receipt deletes. Fix Important 2 to 4 before anyone runs the move on staging or production.

## Lead follow-up (fix round, branch w8/p39)
- I1: row-gone folders wait 7 days after their newest object; circuit breaker (over 20 row-gone folders, or over half of examined folders) holds all row-gone deletes, logs at error level and reports via the worker error reporter. Live-row path unchanged (1 h). Tests: grace, both breaker rules, live path. Note: with very few folders on a page a single legitimately gone folder can trip the half rule and stay held until more live folders exist (conservative, logged at error level).
- I2: runbook reordered (copy, drain, copy again, flag + restart, remove source, dry run; rollback mirrored). Script refuses forward `--remove-source` unless `S3_IMPORTS_PRIVATE=true`, and rollback removal unless false.
- I3: privacy check accepts only 401/403; CDN/custom-domain limit documented.
- I4: `assertStoresAreDistinct` canary (tested) runs before any `--remove-source`.
- I5: S3 listing drops items without `LastModified` (tested).
- Minors: folder-less keys are their own runs so the cursor is correct (tested); one batched `findMany` per page; S3 client 5 s connect / 30 s request timeouts; media-contract comments fixed; `s3:ListBucket` and versioning notes added; script boolean parsing is strict like the API. Minor 4 (budget scope) documented. 9 and 10 left as is.
