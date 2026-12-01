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
