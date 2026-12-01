# P23b visitor payment API and receipt upload

Status: NEEDS_CONTEXT (all P23b work done; one regression check needs a one-line edit in an unowned file).

Worktree: F:\wtt-wt\p23b (branch w4/p23b). Not committed.

## Result
- Unit F tests: red on HEAD (3 files, module missing), green after: 3 files, 11 tests.
- payments e2e: red 5/5 on HEAD, green 5/5. receipts e2e: red 6/6 on HEAD, green 6/6.
- Regression (public-account-registrations, public-account-isolation, online-registration-cross-flow, media-upload): green.
- permission-coverage: 1 failure. "every public/account handler needs SsrInternalGuard and PublicSessionGuard" has `toHaveLength(9)` (test/permission-coverage.e2e-spec.ts:85); the new PUT receipt handler makes it 10, all guarded. Needs the lead to change 9 to 10 (file not in the P23b row).
- typecheck and lint of @kamito/api: clean.

## Deviations
- Declared Content-Length over the cap is refused in registration-receipt.service.ts before `receiveUpload`. receiveUpload destroys the socket after its own 413, which resets large (1.1 MiB) uploads on the client before it reads the answer. The streaming cap in receiveUpload still covers chunked bodies.
- Receipt e2e uses plain node http for the 413 case for the same reason; other cases use supertest.
- Empty body maps to 415 RECEIPT_INVALID (receiveUpload's 422 EMPTY_UPLOAD is remapped).

## Update (lead-approved follow-up)
- Edited apps/api/test/permission-coverage.e2e-spec.ts:85, toHaveLength(9) -> (10). Nothing else changed.
- DB target printed: localhost:5433/kamito_tt_w1p23b_test.
- permission-coverage + public-account-registrations + public-account-isolation + online-registration-cross-flow + media-upload: 5 files, 42 tests green.
- @kamito/api typecheck and lint clean.
- Status: DONE. Not committed.

## Review fixes (approve-with-fixes)
Red before fix (recorded first): unit view tests 2 red (M1, M5); pair spec I1 test red (201 instead of 409); guards spec 2 of 5 red (upload 1 min past due and under-lock re-check both gave 200).
- I1: assertRoom takes owned ids on fee sub-events; query is AND:[named, visibleToMe]; free sub-events unchanged (flagged duplicate still 201, e2e).
- M1: buildPaymentView(row, ctx, mayAct, now): at/after paymentDueAt canUploadReceipt=false and transfer=null, state stays AWAITING. Receipt service assertUploadable refuses paymentDueAt <= now with 409 PAYMENT_NOT_AWAITING, in the pre-check and again under the row lock (file deleted; e2e holds the lock to prove it). P23c untouched.
- M5: transfer gated on mayAct (unit).
- M2: chunked 1.1 MiB body without Content-Length gives 413 RECEIPT_TOO_LARGE, no key, no file (guards spec).
- M9: stale comment fixed; 401/403 and 404 (other account) cases; 503 RECEIPT_UPLOAD_UNAVAILABLE (s3 driver, incoming bucket == main bucket, own spec); doubles fee submit = one row/fee/code; isolation spec route list now ten (receipt PUT added, nothing else); code test uses 100 draws with at most one repeat; allocatePaymentCode exhaustion unit test.
- New spec files (each under 200 lines): public-account-registration-{pair-payments,receipt-guards,receipt-unavailable}.e2e-spec.ts.
Results: DB localhost:5433/kamito_tt_w1p23b_test. 13 files, 78 tests green (3 unit files incl. new, 5 P23b e2e, permission-coverage, public-account-registrations, public-account-isolation, online-registration-cross-flow, media-upload). typecheck and lint clean. Guards spec re-run twice more: green.
Status: DONE. Not committed.
