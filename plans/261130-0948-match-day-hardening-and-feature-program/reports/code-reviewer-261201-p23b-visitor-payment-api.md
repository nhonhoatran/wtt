# Code review: P23b visitor payment API and receipt upload

Worktree `F:\wtt-wt\p23b` (branch w4/p23b, base 66accb9), uncommitted. Spec: phase-23b (binding) and plan.md Validation Log Session 3.

## Scope
- Files: 5 modified (submit, cancel, query, view, module), 8 new src (code, context, view, sniff, receipt service, controller, 3 unit tests), 2 new e2e, permission-coverage 9 → 10 (lead approved). About 700 LOC.
- All files are under 200 lines (receipt service 105, submit 106, receipts e2e 177). Ownership respected: nothing under packages/, docs/, worker, media-upload-stream.ts, admin or client was touched.

## What I ran (DB `localhost:5433/kamito_tt_w1p23b_test`, Redis db 10; I printed the DB target before every run)
- `pnpm --filter @kamito/api typecheck`: clean. eslint on the changed files: clean.
- Unit tests `src/modules/public-account/registrations`: 3 files, 11 tests, green.
- New e2e (payments and receipts): 2 files, 11 tests, green.
- Regression (public-account-registrations, public-account-isolation, online-registration-cross-flow, media-upload, permission-coverage): 5 files, 42 tests, green.
- Two scratch probe specs against the real Nest app. They live only in the scratchpad; the worktree was not edited. Results:
  - Chunked 1.1 MiB: 413 `RECEIPT_TOO_LARGE`, `Connection: close`. Chunked 4 MiB: client `ECONNRESET`. In both cases there is no DB key and no file.
  - Exactly 1 MiB, declared or chunked: 200. 1 MiB + 1 byte: 413 on both paths. The declared-length 413 keeps the connection alive, so the body is drained and not reset.
  - `IMAGE/PNG; charset=binary`: 200, stored as `image/png`. A missing Content-Type, `image/svg+xml` and `application/octet-stream` each give 415.
  - A polyglot (`FF D8 FF E0` followed by `<html><script>`) declared as `image/jpeg` gives 200. This is expected: the sniff only checks the signature, and P23c serves receipts with nosniff and a CSP sandbox.
  - Four concurrent PUTs: all 200. Exactly one file remains, and it equals the DB key.
  - Upload while a tx holds the row lock and sets paidAt (confirm), CANCELLED/REGISTRANT (cancel) or CANCELLED/PAYMENT_EXPIRED (sweep): 409 `PAYMENT_NOT_AWAITING` in each case, the new object is deleted and the DB stays NULL.
  - s3 driver without `S3_INCOMING_BUCKET`: 503 `RECEIPT_UPLOAD_UNAVAILABLE` in 14 ms on a declared 1.1 MiB body (the body is not read), and the list shows `canUploadReceipt: false`.
  - Row 6 h past `paymentDueAt` that the sweep has not reached yet: still AWAITING with `canUploadReceipt: true` and the transfer block, and the upload gives 200.
  - Doubles: the registrant submits MD [A,B], then the owner of B submits MD [A,B]. Both get 201 with two different codes, and both accounts see both rows AWAITING with transfer blocks.
- Read only: P23c and P23d specs (lock order, sweep predicate, retention, receipt serving headers), shared contracts, media-upload-stream, the storage drivers, the HTTP exception filter, db-error-map.

## Overall
The implementation is solid and matches the binding spec. The settings are read before the tx. The fee and due time are snapshotted. The code is drawn per character with `crypto.randomInt` from the shared alphabet. The fail-closed paths are `PAYMENT_UNAVAILABLE` and the 503. The view is pure, shows `transfer` only while AWAITING, and never selects or echoes `receiptKey`. The upload refuses cheap cases first, then streams under the cap, sniffs, and only then swaps under the row lock with a re-check; the old object is deleted after commit and the new one on failure. The audits contain no PII. The probes confirmed the lock, re-check and replace semantics under concurrency and under all three races. No Critical findings.

## Critical
None.

## Important
**I1. Doubles: "the pair pays once" holds per row, not per pair** (`registration-submit.service.ts:97-105`, `assertRoom`; probe L)
- Failure: the registrant files [A,B]. The partner who owns B already sees that row and its transfer card in the account list, but can still file [A,B] again. `assertRoom` only blocks the caller's own duplicate (`registrantId: userId`), so the second row is created with the hidden `DUPLICATE_PENDING` flag, its own fee, code, QR and deadline. Both accounts then list two AWAITING rows for one pair. If both partners pay, BTC has to reject one row and issue a manual refund. Partners registering the same pair is a common real-world case.
- Before P23b this was harmless (the admin rejected the duplicate). With fees it becomes a double-payment path.
- Fix (lead decision; it changes rule 3 in `docs/online-registration.md`): treat a PENDING row in the same sub-event that names a player the caller owns as the caller's own duplicate, and answer `REGISTRATION_EXISTS`. The caller already sees that row in the list, so the refusal leaks nothing. The existing "shared public player, owned by neither" case keeps its admin-only flag (e2e `public-account-registrations:198`). Sketch (pass `owned` into `assertRoom`):
  ```ts
  const visibleToMe = { OR: [{ registrantId: userId }, { playerAId: { in: owned } }, { playerBId: { in: owned } }] };
  if (await tx.registration.findFirst({ where: { AND: [named, visibleToMe] }, select: { id: true } })) throw visitorError('REGISTRATION_EXISTS');
  ```
  The fix could be limited to `feeVnd > 0` if the lead wants free sub-events untouched. If the lead defers instead: P24a should steer the partner to the existing row, and P24b should show `DUPLICATE_PENDING` next to the payment state.

## Minor
**M1. Deadline vs sweep (needs a lead answer; the code follows the binding spec)** (`registration-payment-view.ts:35-37`, `registration-receipt.service.ts:83`; probe J)
- The user's Session 3 wording is "a receipt sent **before the deadline** stops the auto-cancel". P23b and P23d implement "while AWAITING / before the sweep".
- Failure: a row past `paymentDueAt` keeps `canUploadReceipt: true` and the transfer card until the next sweep. That is 5 minutes, or unbounded while the worker or Redis is down. Any image with valid magic bytes then removes the row from the sweep for good (the predicate is `receiptUploadedAt IS NULL`). A visitor who pays after the deadline without a receipt gets auto-cancelled, and BTC must refund because there is no reopen.
- Options: (a) refuse when `paymentDueAt <= now` (409 `PAYMENT_NOT_AWAITING`) and set `canUploadReceipt`/`transfer` false past due; or (b) keep the current behaviour and document that the deadline is enforced at sweep cadence.

**M2. The streaming cap path has no test, and oversize chunked bodies can reset**
- The e2e only covers a declared Content-Length (`public-account-registration-receipts.e2e-spec.ts:105-139`). Nothing exercises the `PAYLOAD_TOO_LARGE → RECEIPT_TOO_LARGE` mapping (`registration-receipt.service.ts:92`) or the discard after a stream overflow.
- Probe: chunked 1.1 MiB gave a clean 413; chunked 4 MiB gave `ECONNRESET` (receiveUpload's `cutRequest`).
- Fix: add a chunked case that accepts "413 `RECEIPT_TOO_LARGE` or a reset" and asserts no DB key and an empty dir.
- Note for P24a: send a Buffer of at most 1 MiB (with Content-Length) to `API_INTERNAL_URL`, so that it stays on the clean pre-check path. Also check the front proxy body limit on the browser → Next hop: nginx's default `client_max_body_size 1m` rejects a 1 MiB file plus multipart overhead with an HTML 413.

**M3. Orphan receipts escape retention** (`registration-receipt.service.ts:44-72,98-104`)
- Failure: a crash (OOM, kill) between `put` and commit, or between commit and the old-key delete, or a failed delete (only a warn log), leaves a bank-transfer screenshot under `private/payment-receipts/<id>/`. P23d's retention is DB-driven (`receiptKey` of rows), so such an object is never removed and the 30-day promise breaks for it. Registrations deleted by cascade (sub-event delete) have the same effect.
- This is accepted by the spec's risk table, but crashes are not logged at all.
- W8 follow-up: add `ObjectStorage.list(prefix)` or `deletePrefix`, and have retention delete the whole `receiptKeyFor(id, '')` prefix. Every key carries the registration id, so this also covers replaced, failed and cascaded objects.

**M4. Ambiguous commit** (`registration-receipt.service.ts:69-71`, theoretical)
- If COMMIT succeeds but the connection drops before the ack, the catch deletes the new object that the row now references.
- Effect: the admin GET (P23c) answers `RECEIPT_NOT_FOUND`, and the visitor can upload again. Document this; no change needed.

**M5. `transfer` is not gated on `mayAct`** (`registration-payment-view.ts:37`)
- Today every caller only builds views for rows the caller can see, so `mayAct` is always true. A future caller that passes `false` would still get the bank card and QR.
- Fix: use `awaiting && mayAct && ctx.bank`, and add the matching unit assertion.

**M6. Error-tracking noise** (probe K log: level 50 "request handler failed" for `RECEIPT_UPLOAD_UNAVAILABLE`)
- Every 503 caused by config, and every client abort mid-upload (raw stream error → 500), is error-logged and reported to error tracking.
- W8 follow-up (`http-exception.filter.ts:63`, outside P23b): add `RECEIPT_UPLOAD_UNAVAILABLE` to `THROTTLED_REPORT_CODES` or log it at warn; map a premature close to a non-5xx.

**M7. Whole-object read-back for a 12-byte sniff** (`registration-receipt.service.ts:54`)
- On the S3 driver this costs about 2 MiB transient memory per upload (`collect`, then GET, then a `Buffer.from` copy) and an extra 1 MiB GET.
- Acceptable at this scale. Optional: peek the first chunk of `req` (`read` + `unshift`) before `receiveUpload`.

**M8. Payment-code collision race** (`registration-payment-code.ts:19-25`)
- A concurrent insert of the same code gives P2002, which reaches the visitor as 409 `DUPLICATE` (not a visitor code) with no retry. Odds are about 1 in 7e8 per concurrent pair; the spec accepts this.
- Optional: retry the tx once when P2002 targets `paymentCode`.

**M9. Test hygiene**
- (a) Stale comment at receipts e2e `:107`. The declared-length path no longer cuts the connection (probe: keep-alive), so supertest would work here too.
- (b) No runtime 401/403 for the new route. `public-account-isolation.e2e-spec.ts:66` still sweeps "nine visitor routes"; permission-coverage checks the metadata only. Add the no-cookie 401 and wrong-secret 403 cases to the owned receipts e2e.
- (c) Not covered: the 503 path, a doubles fee submit, and the `allocatePaymentCode` exhaustion → `SERVICE_UNAVAILABLE` (a fake tx is enough).
- (d) `registration-payment-code.test.ts:9-11` (500 unique codes) fails with p ≈ 1.7e-4 per run. Use 100 codes or drop the test.
- (e) The implementer report says "payments e2e red 5/5 on HEAD". The free-sub-event test should pass on HEAD, because P23a already returned `payment: null`. I did not verify this; it is harmless since that test is not F-marked.

## Deviations, judged
1. **Content-Length pre-check in the service: accept.** It gives a clean 413 over keep-alive, and Node drains the declared body. The drain is bounded by Node's 300 s `requestTimeout` and reachable only by SSR-secret callers. Duplicating receiveUpload's own check is the price of import-only media code. Next → API is direct (`http://api:3000`), so no proxy strips the length; see M2 for streamed or forwarded bodies.
2. **Raw `http` for the 413 e2e: sound** for the declared path. Fix the stale comment and add chunked coverage (M2, M9a).
3. **Empty body → 415 `RECEIPT_INVALID`:** this is what the spec says, so it is not a deviation.

## Focus checklist
- Submit: the fee and due time come from `subEvent.entryFeeVnd` and `event.paymentDeadlineHours` inside the tx, and CHECKs back the snapshot. The code uses CSPRNG with unbiased `randomInt` per character, a pre-check of up to 5 draws inside the tx, and the unique index as backstop (M8). `PAYMENT_UNAVAILABLE` gives 409 with no row (e2e). Free sub-events behave as before, apart from `feeVnd: 0` in the audit. Doubles: see I1. The audit has no PII.
- Views: AWAITING-only transfer, `canUploadReceipt = AWAITING && mayAct && receiptsEnabled`. There is no `receiptKey` (it is not selected), and `cancelReason` is mapped. Isolation comes from the visibility predicate (registrant or owner); the partner owner sees the card and may upload, as the spec allows.
- Upload security: guards come first, then the per-user `account-write` limiter (fails closed), then the type allow-list, magic sniff, 1 MiB cap on both paths, row lock with re-check, replace and delete semantics, and the 503 before the body is read. The key is never echoed, and errors map to fixed visitor codes. All of this was verified above.
- Cancel: the CAS writes `cancelReason: 'REGISTRANT'`; a paid row derives `REFUND_NEEDED` (e2e). A cancel racing a confirm or the sweep is serialised by the row lock or CAS (P23c and P23d use the same lock), and the upload races were probed.
- Standards: kebab-case names, files under 200 lines, the error codes and statuses equal the shared contract (`Record<PublicAccountErrorCode>`), and logs contain only ids.

## Recommended actions
1. Lead decides I1 (block the same-pair duplicate when the caller owns a named player) and M1 (deadline vs sweep).
2. Implementer: M5 (one-line gate), M9a/b/c tests including a chunked 413 (M2), and the M9d flake.
3. W8 or follow-ups: M3 prefix cleanup in retention, M6 report throttling. Send P24a the M2 notes (Buffer of at most 1 MiB, front proxy limit, client-side downscale).

## Unresolved questions
- I1: should a second PENDING registration naming a player the caller owns be refused (fee sub-events only, or always)?
- M1: is the payment deadline enforced at the due time or at the next sweep? This decides whether uploads and the transfer card stop at `paymentDueAt`.

**Status:** DONE_WITH_CONCERNS
**Summary:** P23b is correct against the binding spec. All checks are green (typecheck, lint, 11 unit tests, 11 new e2e tests, 42 regression tests), and the probes confirmed the upload races, caps and fail-closed paths. One product-level money issue (I1) and one deadline-semantics question (M1) need the lead.
**Verdict:** approve-with-fixes.
