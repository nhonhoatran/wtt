# P23c implementer report: organizer payment API and fee settings

Saved by the lead from the implementer's hand-back. Worktree: F:\wtt-wt\p23c (w4/p23c, base 66accb9). Nothing is committed.

## Status
DONE.

## Changes (apps/api)
### New files
- `online-registration-admin/registrations/registration-payment.service.ts` (92 lines):
  - confirm, unconfirm and refunded each take the Registration row lock only;
  - a repeat call returns 200 with no second audit;
  - the receipt read refuses any key outside `PAYMENT_RECEIPT_PREFIX`.
- `…/admin-registration-payments.controller.ts`: 3 POST routes and the receipt GET, all on `tournaments.update` with `ParseUUIDPipe`.
- `…/registration-receipt-response.ts`: receipt response headers.
- `sub-events/sub-event-fee-guard.ts`:
  - a fee above 0 needs a complete bank account, otherwise 422 `PAYMENT_ACCOUNT_MISSING` on the fee field;
  - an unchanged fee is never refused.
- `test/admin-registration-payments.e2e-spec.ts`.

### Modified files
- `registration-approval.service.ts`: `feeVnd > 0 && !paidAt` returns 409 `PAYMENT_NOT_CONFIRMED`, checked after the row lock.
- `registration-rejection.service.ts`: response `data.refundNeeded`; the audit `after` includes it.
- `admin-registration-view.ts`: the payment block uses `receipt: { uploadedAt }` only and never the key; it uses a names map.
- `registrations-query.service.ts`:
  - new filters `payment` and `code`;
  - AWAITING rows sorted by `paymentDueAt`, then id;
  - one `user.findMany` per page to resolve names.
- `admin-registrations.module.ts`.
- `sub-events/sub-event-dtos.ts`: `entryFeeVnd` in `formatDefaults`, used by create, update and bulk.
- `sub-events/sub-events.service.ts` (188 → 195 lines): the guard runs on create, bulk and update.
- `events/event-dtos.ts`: `paymentDeadlineHours`, 1..336.
- `revalidation/route-tag-coverage.ts`: 3 `none(...)` entries.

## Tests
`admin-registration-payments.e2e-spec.ts` has 9 tests: 9 red on HEAD, 9 green after. They cover:
- confirm: idempotent; 3 concurrent confirms write one audit; 409/404/400 cases;
- the approve gate;
- reject → `refundNeeded`, then refund (idempotent);
- 409 `REFUND_NOT_NEEDED`;
- unconfirm;
- filters and code search;
- the receipt: 404, then 200 with the exact bytes and headers, and no key in the list;
- RESULTS_OPERATOR gets 403 on all 4 routes;
- fee/deadline validation and the bank-account guard.

Checks (DB target `kamito_tt_w1p23c_test` printed each run):
- api typecheck and lint: clean.
- 11 e2e files, run sequentially: 86/86. These are `admin-registration-payments`, `admin-registrations`, `admin-registrations-concurrency`, `online-registration-cross-flow`, `match-rule-lock`, `events`, `event-registration-window`, `catalogs`, `audit-service`, `permission-coverage` and `cache-tags-coverage`.
- Unit tests in `sub-events`, `revalidation`, `events` and `online-registration-admin`: 8 files, 40/40.

## Deviations
1. The receipt e2e uses `useTempUploadDir()` (local driver, OS temp dir), as the phase file names it.
2. Errors come back as `{ error: { code, message, fields } }`.
3. `z.infer` is applied locally to `registrationPaymentActionBody`; packages are untouched.
4. Confirm checks `REGISTRATION_NOT_PENDING` before the already-paid shortcut, so a repeat confirm on an approved paid row returns 409.
5. Unconfirm on an unpaid pending row returns 200 with no audit.
6. Refund on a free row returns 409 `REFUND_NOT_NEEDED`.
7. A receipt GET for an unknown id returns 404 `REGISTRATION_NOT_FOUND`; a known id with no receipt returns `RECEIPT_NOT_FOUND`.
8. The fee guard skips a PATCH when the fee is unchanged.

Docs impact: `online-registration.md` and `auth-and-rbac.md` (new routes and states).

## Review fixes (2026-12-01)

Applied I1, S2, S3, S4 and M1-M6 from code-reviewer-261201-p23c-organizer-payment-api.md in F:\wtt-wt\p23c. Not committed.

**Red before the fix** (6 new tests added to `admin-registration-payments.e2e-spec.ts`, run on the unfixed code): 6 failed, 9 passed (15 total). Failures: filter combinations returned both REJECTED and CANCELLED rows, unconfirm on a REFUND_NEEDED row got 409, a long code got 400, a foreign receipt key and a text/html receipt were served (200), the old fee was missing from the audit `before`. The delete test first failed on EVENT_PUBLISHED (the fixture event is published); the test now sets the event to DRAFT, as the spec says. The EISDIR storage-failure assertion sits in the receipt test, which was already red.

**Green after the fix:** new spec 15/15. Phase 11-file regression list: 11 files, 92 tests passed. Typecheck and lint of @kamito/api clean. `db:print-target` showed `kamito_tt_w1p23c_test`.

Changes:
- I1 + S3 (`registrations-query.service.ts`): `AND: [paymentWhere, codeWhere]`. PAID = paidAt set and status PENDING/APPROVED; REFUND_NEEDED = paidAt set, refundedAt null, status REJECTED/CANCELLED; AWAITING unchanged. Tests: CANCELLED+REFUND_NEEDED returns only the cancelled row; PENDING+REFUND_NEEDED and APPROVED+AWAITING return []; APPROVED+PAID and PENDING+PAID each return their own row.
- S2 (`registration-payment.service.ts`): unconfirm works on PENDING, REJECTED and CANCELLED rows with paidAt set and refundedAt null; 409 `REGISTRATION_NOT_PENDING` for APPROVED and refunded rows. State is AWAITING (pending) or UNPAID (decided). Audit `before` also records the status. Test: reject a paid row, unconfirm, state UNPAID, row leaves REFUND_NEEDED; a refunded row gives 409.
- S4 (`sub-events.service.ts`, now 198 lines): delete inside the transaction refuses with 409 `SUB_EVENT_HAS_PAYMENTS` ("Nội dung có đăng ký đã thanh toán, không xóa được") when any registration has paidAt; the sub-event stays. Test sets the event to DRAFT, confirms a payment, checks the 409 and that the row still exists.
- M1: the receipt read maps only ENOENT / NoSuchKey / NotFound / HTTP 404 to `RECEIPT_NOT_FOUND`; everything else is rethrown (global filter 500, key not logged). Test uses the real local driver with a directory in place of the file (EISDIR) and expects 500, so no mock.
- M2: `.max(40)` dropped from `code`; a 42-character statement line gives 200 and an empty page.
- M3: `subEvent.update` audit `before` includes `entryFeeVnd`; test checks 130000.
- M4: the receipt key must start with `private/payment-receipts/<id>/` and the mime must be in `PAYMENT_RECEIPT_TYPES`, otherwise 404. Tests: a key of another registration, and `text/html`.
- M5 tests: guard on single create and on bulk (`defaults.entryFeeVnd`) without a bank account (nothing created); unchanged-fee skip (200 with the bank removed, changed fee 422); `refundedBy` name present; `refundNeeded: true` in the reject audit.
- M6: space restored in `route-tag-coverage.ts`.

Recorded only: S1 and S5 go to P24b. Waived fees are handled as "Đã nhận tiền" with the note "Miễn lệ phí"; no new feature.

Docs note: a repeat confirm on a decided paid row returns 409 (review deviation 4); unconfirm now also covers REFUND_NEEDED rows.

## Spec split (200-line rule)

The 331-line spec was split with every assertion unchanged:
- `test/admin-registration-payments.e2e-spec.ts` (112 lines, 7 tests): confirm, refusals, approve gate, reject and refund, unconfirm, unconfirm on a REFUND_NEEDED row, RBAC.
- `test/admin-registration-payment-filters.e2e-spec.ts` (118 lines, 5 tests): AWAITING and code filters, receipt stream, AND filters, long code, receipt binding and storage failure.
- `test/sub-event-fee-settings.e2e-spec.ts` (90 lines, 3 tests): fee and deadline, SUB_EVENT_HAS_PAYMENTS delete, bank guard, unchanged-fee skip, fee audit.
- Shared setup in `test/support/admin-registration-payment-kit.ts` (66 lines). `registration-payment-fixtures.ts` is untouched.

Result: the 3 specs 15/15 passed. The phase regression list in the same sequential run: 13 files, 92 tests passed (15 + 77, same total as before). Typecheck and lint of @kamito/api clean. `db:print-target` showed `kamito_tt_w1p23c_test`.
