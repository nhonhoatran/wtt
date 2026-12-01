# P23a code review: payment schema, contracts, VietQR, private storage

Worktree `F:\wtt-wt\p23a` (branch w4/p23a, base faf75d6), uncommitted. 17 modified + 9 new files, about 155 changed lines and about 700 new lines. No source edited by the reviewer.

## Verdict
**approve-with-fixes.** The migration, CHECKs, VietQR builder, helpers, contracts and compile-through are correct and match the spec. There are no Critical issues. One Important issue (I1) needs a lead decision before commit: routing `private/` to the private bucket also moves the existing Excel import workbooks. The rest are small hardening and test-precision items.

## Scope and what was verified
**By running** (p23a test.env; DB `localhost:5433/kamito_tt_w1p23a_test` printed before every DB command; Redis db 9):
- `prisma migrate status`: up to date. `prisma migrate diff --from-config-datasource --to-schema prisma/schema --script`: "empty migration". The applied `_prisma_migrations.checksum` equals sha256 of `migration.sql`, so the reviewed file is the applied one.
- DB catalog: all 8 CHECKs are present and validated, with definitions matching the spec. `MatchFormat_/GroupScoringRule_single_default` and both `PlayerClaim_*_key` partial indexes are still present. The migration has no DROP, RENAME or ALTER COLUMN.
- CHECK probe on a rolled-back `TEMP TABLE (LIKE "Registration" INCLUDING CONSTRAINTS)`: all 16 cases behaved as expected. Legacy-shaped rows pass in PENDING, APPROVED, REJECTED and CANCELLED. Every half-set or illegal shape is rejected by the intended constraint.
- VietQR: the golden vector matches. `crc16('123456789')=29B1`. An independent table-driven CRC over UTF-8 agrees on the golden body (C68F). A 20,000-case random fuzz parsed with an independent recursive TLV parser had 0 mismatches (tags in order, lengths, CRC). Bad input throws RangeError.
- All 12 BINs match the live list at https://api.vietqr.io/v2/banks.
- Tests:
  - shared unit: 34 files, 222 tests pass.
  - foundation e2e: 15/15.
  - regression list (11 files incl. foundation and settings-replica-consistency): 79/79.
  - client `registration-form-state` + `account-error-copy`: 9/9.
  - api `media-public-files.controller.test`: pass.
- Typecheck: shared, api, worker, client and admin all pass.
- API lint: one error only, the pre-existing `ranking-publish.seed.ts:92`. Main fixed it in 224950b, which this branch lacks. That commit touches no p23a file, so a rebase removes it (answers the implementer's Q3). The changed API files lint clean.

**By reading:**
- Media serving: no static serving of `UPLOAD_LOCAL_DIR`.
- View whitelists: `receiptKey` is never selected or mapped.
- Audit payloads are explicit.
- Settings permissions are ADMIN-only.
- The behaviour of the import storage lifecycle.

## Critical
None.

## Important
**I1. `private/` routing silently moves existing Excel import workbooks** (`packages/shared/src/object-storage/s3-object-storage.ts:53-56`, `media/media-contract.ts:35-36`)

Import files already use `private/imports/<id>.xlsx` (`apps/api/src/modules/imports/imports.service.ts:57`, since P05). They contain player PII and are kept for 30 days (`import.retentionDays`). The spec says "routes `incoming/` and `private/`" and did not account for them. The new unit test only pins receipts.

Failure scenario, on a deployment that already sets `S3_INCOMING_BUCKET`:
1. Workbooks uploaded before the deploy are in `S3_BUCKET`. After the deploy every `get`/`stat` looks in the incoming bucket.
   - A pending validate fails with "Không tìm thấy file đã tải lên" (`import-validate-processor.ts:17`).
   - A pending commit fails with the misleading "đã bị xóa do quá hạn lưu" (`import-commit-processor.ts:17-19`).
2. The retention sweep (`import-file-cleanup-processor.ts:48-55`) deletes in the wrong bucket. S3/MinIO `DeleteObject` on a missing key returns success, so `fileDeletedAt` is set (line 26). The workbook then stays in `S3_BUCKET` forever, which is the bucket the deployment guide warns may be public as a whole.
3. During a rolling deploy, a mismatched API and worker version read different buckets.

Fix (lead decides; either is fine, silent is not):
- (a) Route only receipts: a `RECEIPT_PREFIX = 'private/payment-receipts/'` constant used by `receiptKeyFor` and `bucketFor`. Imports keep today's behaviour. Zero transition.
- (b) Keep `private/` routing, which is a privacy gain for workbooks. Add:
  - a pre-deploy runbook step: drain or cancel pending imports, and move `private/imports/` from `S3_BUCKET` to `S3_INCOMING_BUCKET` (`mc mirror` / `aws s3 sync` then delete);
  - a unit test pinning `private/imports/x.xlsx` → incoming;
  - the docs update.

If the deployment guide's open item 13 still holds (S3 not yet run with a real bucket), (b) reduces to the test and docs.

## Minor
**M1. `hasPrivateStorage` does not fully fail closed** (`packages/shared/src/media/storage-env.ts:22-24`)
- Scenario: an operator sets `S3_INCOMING_BUCKET` equal to `S3_BUCKET`, for example reading the docs' "empty = same bucket" as "set it to the same bucket". The function returns true, and P23b stores receipts in the public bucket.
- Fix: `STORAGE_DRIVER === 'local' || (!!S3_INCOMING_BUCKET && S3_INCOMING_BUCKET !== S3_BUCKET)`, add `S3_BUCKET` to the `Pick`, plus a test.
- Optional: once I1 settles on a receipt-only prefix, make `S3ObjectStorage.put` refuse that prefix without an `incomingBucket`. A future call site that forgets the guard then cannot leak.

**M2. `crc16CcittFalse` is Node-only and silently wrong on non-ASCII input** (`packages/shared/src/vietqr-payload.ts:34`)
- `Buffer.from(text, 'ascii')` keeps only the low byte. Verified: for 'Đ' it returns `F3C1`, while the UTF-8 reference is `4426`.
- `Buffer` does not exist in the browser, yet the module is exported from the root barrel (`index.ts:53`). A client or admin call (for example a P24b settings QR preview; Vite has no Buffer polyfill) would throw `ReferenceError`.
- Not reachable today: the builder validates ASCII and the payload is built server-side.
- Fix: loop over `text.charCodeAt(i)` and throw RangeError on values above 0x7F. This is isomorphic and needs no Buffer.

**M3. Foundation e2e precision** (`apps/api/test/registration-payment-foundation.e2e-spec.ts`)
- **Generic CHECK regex.**
  - `CHECK = /check constraint/i` (line 9) matches any constraint. "rejects a negative fee" (80-82) stays green even without `Registration_fee_check`, because the shape check also rejects -1.
  - Verified: Prisma's P2039 message names the constraint, and Postgres reports `Registration_fee_check` first.
  - Fix: assert the constraint name in each case.
- **Half-set refund not tested.** "half-set paid, refund and receipt" (95-100) never tests `refundedAt` without `refundedById`. The DB rejects it (verified), but no test pins it.
- **Fixed code `KMTEEEEEE` persists** (113). If a run is aborted, afterAll does not run, and the next run fails on the first insert in the shared `_test` DB. Fix: use `randomPaymentCode()`.
- **Order coupling.** Line 166 depends on the first test's row, so a `-t` single-test run fails. Lines 169 and 173 use `find(...)!`, so a miss gives a TypeError instead of an assertion message.
- **Wrong comment.** The comment on line 25 ("fresh second player") does not describe the code.

**M4. Account holder name accepts control characters** (`packages/shared/src/payment-settings.ts:57`)
- A NUL makes Postgres jsonb fail (verified: P2039 / 22P05), so the PUT returns 500. A bidi override (U+202E) is also accepted, and the name is shown to registrants.
- ADMIN-only input, and other free-text settings already share the pattern.
- Fix: `.refine` to reject `[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]`.

## Low / informational
- **L1. Migration locks.**
  - Run as one implicit transaction, the script holds ACCESS EXCLUSIVE on `Event` (line 5), `Registration` (8, 31) and `SubEvent` (21, 48) until commit:
    - the ADD COLUMNs use constant defaults, so they are metadata-only on PG 17;
    - the two plain CREATE INDEX statements and the CHECK validation scans are small.
  - The real risk is the lock queue behind a long reader of `Event`, which stalls public reads, plus possible deadlocks with transactions that lock SubEvent before Event.
  - The plan already says "deploy outside match hours". Optionally add a `lock_timeout` for the deploy session to the runbook.
  - A code-only rollback is safe without the SQL: old code writes rows that satisfy every new CHECK.
- **L2. `formatVnd('vi')` uses U+0020 before `đ`** (`registration-payment.ts:58`), so the unit can wrap alone on narrow cards. Intl gives `150.000 ₫` with U+00A0. Avoiding Intl is the right choice: no difference between Node ICU and browser ICU, and no hydration mismatch. NBSP is optional for P24.
- **L3. Content regex.** `vietqr-payload.ts:46` accepts whitespace-only or space-padded content (verified: `' '` builds a payload). Server-generated codes never do this. Optionally require non-space ends or `[A-Z0-9]`.
- **L4. Unicode uppercasing.** `normalizePaymentCode` uses Unicode `toUpperCase`, so `ſ` becomes `S` (`7f3k9ſ` → `KMT7F3K9S`). Harmless, because codes are lookup keys, not secrets.
- **L5. Docs impact for the post-K docs pass.**
  - `code-standards.md` §Database CHECK list: add the 8 new CHECKs and the `migrate dev` warning.
  - `deployment-guide.md`, `S3_INCOMING_BUCKET` row and "Bucket công khai": the bucket now holds `private/` (receipts, and workbooks if I1(b)); lifecycle rules must be scoped to `incoming/`.
  - `architecture-data-and-media.md`: migration list.

## Deviations (implementer report)
1. p23a env instead of 261128: accepted.
2. Extra builds in the fresh worktree: accepted.
3. Prisma 7 flags `--from-config-datasource --to-schema`: accepted. Ran it; no difference.
4. Placement of `hasPrivateStorage`, `PRIVATE_PREFIX` and their tests in `s3-object-storage.test.ts`: accepted. The files match the spec list; the test placement is an ownership workaround and could move to `media-contract.test.ts` later.
5. No `prisma format`: accepted. A scratch `prisma format` of the whole schema dir changes about 326 lines across untouched files, so the repo is not format-clean and hand alignment is not a regression.
6. BIN list: verified, all 12 match the live VietQR list. The SBV freshness question remains an owner action.
7. Content 1-25 `[A-Za-z0-9 ]`, amount ≤ 13 digits: accepted. These match the EMVCo tag 62 sub-field (max 25) and tag 54 (max 13) limits. Nit in L3.

## Focus checklist
- **Migration.** Additive only. CHECKs equal the spec. Existing rows pass. Schema and DB do not differ. Partial indexes are intact.
- **VietQR.** TLV lengths are counted in characters, which is safe because every field is regex-limited to ASCII. CRC is correct (M2 covers the exported helper). The golden vector passes. Validation and RangeError cases are complete.
- **State and code helpers.** The state table matches all 12 spec rows. Normalisation is correct. The alphabet has 30 characters and none of 0/1/I/L/O/U. `formatVnd` output is correct in vi and en with no ICU dependency.
- **Private storage.**
  - Routing works.
  - The fail-closed guard has a gap (M1).
  - `private/` keys are unreachable publicly: the only public route is `media/public/*path`. It allows only `<purpose>/<yyyy>/<uuid>-<w>.webp`, always prefixes `public/`, and `assertSafeKey` plus `resolvePath` confine it.
  - There is no `useStaticAssets`. Admin nginx proxies only `/api/v1/{admin,auth,media}`. The Next config has no media rewrites.
- **Contracts.**
  - `receiptKey` is not selected in the public view and not mapped in the admin view.
  - Bank data is reachable only through ADMIN settings. `payment: null` and `cancelReason` are mapped.
  - The settings group is last. PUT validates and stores the trimmed, uppercased value; only ADMIN has `settings.update`.
  - Free registrations: no behaviour change (regression suites green).
- **Tests.** The F tests fail on HEAD: the modules and columns are missing, and the S3 test routes to `main`. M3 lists the precision gaps. The e2e paths are real (Nest, Postgres, HTTP). The S3 unit test mocks `S3Client.send`, as the existing tests already did.
- **Standards.** All files are under 200 lines, names are kebab-case, and error handling is explicit (RangeError, typed visitor errors).

## Recommended actions
1. I1: the lead picks (a) or (b). Then add the matching unit test and the docs note.
2. M1 guard tweak and test. M2 isomorphic CRC with a non-ASCII guard.
3. M3 constraint-name assertions, a half-set refund case, a random code, independent tests.
4. Optional: M4, L2, L3. Schedule the L5 docs in the post-K docs pass.

## Unresolved questions
1. I1: should import workbooks move to the private bucket (privacy gain, needs a runbook step), or stay as they are (receipt-only routing)?
2. Is any existing deployment already running with `S3_INCOMING_BUCKET` set? This decides whether I1(b) needs an object move.
3. Tag 01 `12` vs `11` and the amount lock: still pending the owner's scan test with 3 bank apps.
