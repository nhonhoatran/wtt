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
