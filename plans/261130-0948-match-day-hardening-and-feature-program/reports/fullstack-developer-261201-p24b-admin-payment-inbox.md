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

## Review fixes (second pass, after rebase onto main with P24a and P25a)
Rebase clean, install and package build clean, no type gap.

Fixed: I1 fee parser (empty field gives null, comma decimal dropped, minus gives empty), I2 (a failed payment action and any 409 in the decision modal refetch table and counts), I3 (`setCurrentPage(1)` in `applyFilters`), M1 (48 in create `initialValues` and the `toEventFormValues` fallback, no field-level `initialValue`), M2 (`{ code, subEventId }` together), M4 and UI 2/3 (query keyed by the code, loading, miss keeps the box text, lines cleared on typing or pill pick, `hit.payment.code` as table filter, re-login on 401, first KMT+6 code pulled from a pasted line), M5 (each button its own Space item), M6 (S1 sentence decided at click), M7 (StepUpProvider in the fixture), M8 tests, UI 1/4/5/6/7/8/9, free-event hiding.

Notes:
- `event-create.tsx` (outside the P24b row) got one `initialValues` line, as asked for M1.
- The fee parser never reads "." as a decimal (Backspace on "1.500" leaves "1.50", which must stay 150); only a trailing comma plus 1-2 digits is dropped.
- `SearchInput` gained optional `loading`, `status`, `onTextChange` props only.
- Hiding rule: column and payment filter show when any sub-event has a fee above 0 or a row on the page has a payment block; the code search shows when any sub-event has a fee above 0.
- Fixture WindowForm got `paymentDeadlineHours: 48` in its initial values (the field lost its own default).
- Browser spec split into `registration-payment-inbox.browser.mjs` (169 lines), `registration-payment-settings.browser.mjs` and `registration-payment-inbox-support.mjs`; console errors now fail the tests.
- Red evidence: new unit tests red before the fix (import error). Browser fixes checked by reverting the parser, `setCurrentPage` and the two refetches: the fee, page-2 and stale-row tests failed 3/3, then restored.

Results: typecheck and lint clean, unit 204/204, inbox spec 6/6, settings spec 4/4, existing online-registrations 6/6, full admin browser suite 175/175 (an earlier run failed only the fixture deadline default, fixed). The settings-tab test is a smoke test, not F.

### Final changed strings (checklist copy table)
- S1 sentence: "Đã hết hạn chuyển khoản: đăng ký sẽ tự hủy trong vài phút sau khi hủy xác nhận."
- Code search failure: "Không tìm được, thử lại" (no period; the control gets error status).
- Modal summary row label "Thanh toán" (was "Trạng thái"); empty receipt "—" (was "Chưa có"); the code is copyable code; a passed deadline reads "Hết hạn {time}" as warning.
- Row actions order: Duyệt, payment buttons, Từ chối (danger last).
- Code search sits above the "Đã nhận {code}" line; a pasted statement line is reduced to its KMT code.
- Bulk create fee opens on 0.
