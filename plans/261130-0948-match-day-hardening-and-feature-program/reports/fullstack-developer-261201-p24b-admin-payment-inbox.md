# P24b admin payment inbox and fee settings (worktree F:\wtt-wt\p24b, branch w4/p24b)

Status: DONE (not committed; lead commits). Admin only, 13 files modified + 9 created, all under 200 lines.

## F tests
- Unit `registration-payment-labels.test.mjs`: red on HEAD (module has no PAYMENT_* exports, 0 pass) -> green 4/4.
- Browser `registration-payment-inbox.browser.mjs`: red on HEAD with src stashed, 0/5 (390 + 1440 for column/confirm/undo; refund filter + reject warning; modal summary + receipt + code search; fee field + deadline field + settings tab) -> green 5/5.
- Settings "Thanh toán" tab assertion passes on HEAD too (generic page renders the API group; no admin code needed). Kept as a guard.

## Checks
- typecheck clean, lint clean, `pnpm --filter @kamito/admin test` 199/199.
- Existing `online-registrations.browser.mjs` 6/6.
- Full admin browser suite: see lead summary (final run count in the handback).

## Deviations
- `useRegistrationPayment` (useApiMutation) is mounted per row inside `RegistrationPaymentActions`, only when the row has a payment action, not once in the table. Reason: the unowned `online-registrations.fixture.tsx` has no StepUpProvider, so a table-level hook crashed the existing spec. No unowned file touched.
- Code search normalises nothing client-side (API normalises); miss text uses the trimmed upper-cased input.
- A found code replaces the default status=PENDING filter (table is re-keyed on the code) so a bank-statement lookup finds the row whatever its status.
- Fee input: digit grouping via `formatVnd` minus the unit (`feeInputFormatter` in sub-event-labels.ts); clearing shows 0 and sends 0.
- Deadline field: `initialValue` 48 + required rule on the Form.Item (create form has no initial value); cleared value is omitted from the payload, never null.
- Test harness notes: antd Button in its loading-leave animation is named "loading Lưu", so the fee test locates Lưu by `/Lưu$/`; event hub needs mocks for `/progress` and `/admin/media/config`.
