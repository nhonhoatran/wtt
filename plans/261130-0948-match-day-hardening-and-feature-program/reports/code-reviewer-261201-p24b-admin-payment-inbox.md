# Code review: P24b admin payment inbox and fee settings

- Worktree: `F:\wtt-wt\p24b`, branch `w4/p24b`, base `682ba19`. The changes are uncommitted: 13 files modified, 9 new.
- Spec: `phase-24b-admin-payment-inbox-and-fee-settings.md`, including S1, S2, S5 and the waiver line.
- Scope: correctness, security and test quality. UI consistency is out of scope; another agent checks it.
- Date: 2026-12-01.

## What I ran and what I only read

**Ran** in `apps/admin` of the worktree:
- `pnpm typecheck`: exit 0.
- `pnpm lint`: exit 0.
- `pnpm test`: 199/199. `registration-payment-labels.test.mjs`: 4/4.
- `NODE_ENV=test node --test --test-concurrency=1 apps/admin/test/browser/registration-payment-inbox.browser.mjs`: 5/5, 34 s.
- `online-registrations.browser.mjs`: 6/6. This is a regression check for the table refactor and the window-field change.
- Five scratch Playwright probes in the scratchpad. They import the worktree harness and edit nothing in the worktree. They mock the API with its real 409 rules and cover:
  - stale-row 409s;
  - the S1 sentence;
  - a receipt 404;
  - Back after a code hit;
  - fee input edge cases and caret position;
  - the deadline edit mapping, with console capture;
  - double click;
  - button spacing;
  - a filter change on page 2.

**Not run:**
- the full admin browser suite (the implementer reports 170/170);
- the one manual check against the real API (P23c).

**Read only:**
- API: payments controller and service, approval gate, query filters, fee guard, event DTO;
- worker expiry predicate;
- library sources: rc-input-number 9.5.0, rc-field-form 2.7.1, rc-image 7.12.0, Refine core 5.0.12 and antd 6.0.3.

## Critical
None.

## Important

### I1. Clearing a non-zero fee and typing a new one saves 10 times the amount
**Where:** `apps/admin/src/pages/event-hub/sub-event-labels.ts:59` (`feeInputParser`). It is used at `sub-event-edit-modal.tsx:104` and `bulk-sub-event-modal.tsx:149`.

**Scenario** (probe in real Chromium):
1. The sub-event fee is 150.000. Open "Sửa" and click "Lệ phí".
2. Press Ctrl+A, then Backspace. The field shows `"0"` with the caret at 0.
3. Type `200000`. The field shows `"2.000.000"`.
4. Click "Lưu". The PATCH sends `entryFeeVnd: 2000000`.

Backspacing all 7 characters gives the same result. Only selecting the text and typing over it works.

2.000.000 is inside 0..50 000 000, so nothing rejects it. Every registration submitted before someone notices stores the wrong `feeVnd`, which then needs manual cancels or refunds. The bulk modal uses the same parser; I did not probe it separately.

**Cause:**
- `Number('')` is 0, so an empty field becomes the value 0. The value changed (150000 → 0).
- When a `formatter` is set, rc-input-number re-formats the text on every value change, even while the user types (InputNumber.js:458-469).
- So it writes "0" and puts the caret back before it.

**Fix:** return an empty value when there are no digits, so the field stays empty while the user types. Keep `?? 0` in both payloads, so S5 still holds.
```ts
export const feeInputParser = (text: string | undefined): number => {
  const digits = (text ?? '').replace(/\D/g, '');
  return digits === '' ? (null as unknown as number) : Number(digits); // empty → onChange(null); the payload sends 0
};
```
- `getMiniDecimal(null | '')` is empty, not NaN, so `onChange(null)` fires.
- Do not return NaN: blur would then restore the old value, and the field could never be cleared.
- If a cleared field must show "0", set it on blur, not while typing.
- Add the probe steps to the browser spec: an existing fee of 150000, then Ctrl+A, Backspace, type 200000. Expect the field to show "200.000" and the PATCH to send 200000. Also add the unit tests listed in M3.

### I2. A failed payment action leaves the row stale, because the table refetches only on success
**Where:**
- `registration-payment-actions.tsx:26-28` and `use-registration-payment.ts:17-22`: refresh runs only in `onSuccess`.
- The decision path has the same gap: `use-online-registrations.ts:52-58` and `online-registration-approve-modal.tsx:26-29`. That code existed before P24b, but payment changes make the case much more likely.

**Scenario 1** (probe, "Đã nhận tiền" after another operator rejected r1; this table still shows "Chờ chuyển khoản"):
- The confirm fails with 409. The toast reads "Yêu cầu đăng ký không còn ở trạng thái chờ duyệt", which is the correct mapping.
- No list request follows (0).
- The row still shows AWAITING and the same button, so every retry fails the same way.
- The same happens with `REFUND_NOT_NEEDED`, with 404, and with a timeout or offline error. In the last two cases the outcome is unknown, and nothing shows whether the write landed.

**Scenario 2** (probe, decision modal on a row still shown as PAID after another operator undid the confirm):
- Pressing "Duyệt" shows "Chưa xác nhận đã nhận lệ phí" inside the modal. This meets the spec.
- After the modal closes, "Duyệt" is still enabled on that row.

**Fix:**
- Payment actions: refetch after any failure, for example `const done = await mutation.run(...); if (done === null) await onChanged();`. Alternatively, add an `onError` or `onSettled` option to `useApiMutation`. Optionally, add a `reconcile` that reads the row by `filter[code]`.
- Decision modal: on a 409 refusal, refresh the table without closing the modal.

### I3. Changing the payment filter on page 2 or later leaves the table empty, with no way back
**Where:** `online-registration-table.tsx:59-60` (`applyFilters`). The root cause is older: `components/list-filter-bar.tsx:58,70` calls `setFilters` directly. Its comment says Refine resets to page 1, but Refine does not.
- Refine antd 6.0.3 resets the page only in the search form's `onFinish` (antd `dist/index.mjs:844-852`).
- Core `setFilters` keeps `currentPage` (core `index.mjs:6189-6224`).

**Scenario** (probe with 28 pending rows, page size 20):
1. Go to page 2 and pick "Thanh toán: Đã thanh toán".
2. The request is `page=2&...&filter[payment]=PAID`. It shows 0 rows, while the card says "5 lượt" and the pager shows "1" as active.
3. Clicking "1" sends no request, so the table stays empty.
4. Switching to "Chờ chuyển khoản" requests page 2 again. Only the tail of that queue is shown, which hides its first 20 rows.

The same happens with "Cần hoàn tiền", which works against the success criterion "refund-needed rows are listable". The status filter in this table already had this bug, and so do other lists that use `ListFilterBar`.

**Fix:**
- In this table, take `setCurrentPage` from `useTable` and call `setCurrentPage(1)` inside `applyFilters`.
- Later, fix it for all lists in `ListFilterBar`, for example with an `onChange` or `setCurrentPage` prop, and correct its comment. This can go to W8.

## Minor

**M1. The deadline `initialValue` clashes with the edit form.**
- Where: `event-registration-window-field.tsx:68` with `event-info-tab.tsx:41` and `event-form-values.ts:75`.
- Each time the field mounts, rc-field-form logs a dev console.error: "Form already set 'initialValues' with path 'paymentDeadlineHours'. Field can not overwrite it." (captured by the probe).
- Behaviour is otherwise correct, all verified in the probe:
  - an event with 72 shows 72;
  - clearing the field gives "Nhập số giờ" and no PATCH;
  - a value cleared while the field is hidden is left out of the payload.
- Fix:
  1. Remove the `initialValue` from the Form.Item.
  2. Add `paymentDeadlineHours: PAYMENT_DEADLINE_HOURS.default` to the `initialValues` in `event-create.tsx`.
  3. Use `?? PAYMENT_DEADLINE_HOURS.default` in `toEventFormValues`.

  After this, the create body always sends 48, which equals the API default.

**M2. Browser Back after a code hit filters the wrong content.**
- Where: `online-registrations-tab.tsx:30,54-58,81`. `useSubEventParam` pushes a history entry.
- Probe: searching KMT9Z8Y7X selects the sub-2 pill. Pressing Back returns the URL to sub-1, but the `code` state stays.
- The table then queries `subEventId=sub-1&code=KMT9Z8Y7X` and shows "0 lượt", while the search box still shows the code.
- The same happens when the found sub-event is missing from a stale `subEvents` list, because the tab falls back to the first pill.
- Fix: store `{ code, subEventId }`, and pass `code` only while `selected.id === hit.subEventId`.

**M3. The fee parser silently accepts bad input** (`sub-event-labels.ts:59`). Probe results:

  | Input | Field result |
  |---|---|
  | typed `-5000` | 5.000 (sign dropped) |
  | pasted `150.000,50` | 15.000.050 (the decimal part is multiplied by 100) |
  | `abc` | 0 |

  Fix: remove a trailing decimal part, `/[.,]\d{1,2}$/`, before removing non-digits. In vi grouping every `.` is followed by 3 digits, so this pattern can only match a decimal part. Add unit tests for the formatter/parser round trip:
  - typing;
  - pasting `150.000 đ`, `1,500,000` and `150.000,00`;
  - `-5000`;
  - a value above 50 000 000 (it clamps on blur);
  - an empty field.

**M4. Code search details** (`registration-code-search.tsx:23-38`):
- (a) Nothing guards an in-flight search. Two quick Enters can resolve out of order, and the older hit wins.
- (b) A miss after a hit empties the search box, because `onClear` makes `applied` undefined and `SearchInput` resets its text. The miss line still names the code.
- (c) The miss line stays after the user clicks a pill.
- (d) The table's permanent filter is the raw upper-cased input, for example "KMT 7F3K-9Q", not the canonical `hit.payment.code`. It only works because the API normalizes the code again.
- (e) A 401 shows "Không tìm được, thử lại." instead of the re-login dialog.

Fix:
- Normalize with `normalizePaymentCode` from `@kamito/shared`. Invalid input then becomes a miss without a request.
- Pass `hit.payment?.code` to the table.
- Ignore stale responses with a request counter.
- Reset `outcome` when `applied` changes.

**M5. The two payment buttons on refund rows touch.**
- Where: `registration-payment-actions.tsx:32-49` returns a Fragment, which renders as one `Space` item (`online-registration-columns.tsx:26,39,46-48`).
- The probe measured 0 px between "Hủy xác nhận" and "Đã hoàn tiền". The gap between "Từ chối" and "Hủy xác nhận" is 8 px.
- Two money buttons with no gap invite misclicks, although both dialogs repeat the code.
- Fix: render a `<Space size="small" wrap>` inside `RegistrationPaymentActions`. This is for the UI agent too.

**M6. Time-based text is computed at render time.**
- Where: `registration-payment-actions.tsx:29` and `registration-payment-cell.tsx:11`.
- If a table stays open across the deadline, the undo dialog opens without the S1 sentence (and "Hết hạn" does not appear) until something re-renders the row.
- Fix: build the dialog content when the button is clicked, using `useConfirmAction` directly.

**M7. The deviation of mounting `useRegistrationPayment` per row is acceptable.**

It behaves the same as one hook in the table:
- In production every route sits inside `StepUpProvider` (`app.tsx:97`).
- The payment routes have no `@RequireStepUp` (`admin-registration-payments.controller.ts`), and `stepUp` is not set, so no password prompt can appear.
- Double submits are covered by the confirm modal's mask and loading state. In the probe, a double click opened 1 dialog. The API is also idempotent.
- The cost is one MutationObserver per row that has an action, at most one page of rows.

The reason given is weak, though. The fixture is under `apps/admin/**`, and P24b is the sole owner of that folder in Group M (spec line 8), so editing it was in scope.

It also leaves a trap:
- `online-registrations.fixture.tsx:44-55` has no `StepUpProvider`.
- The first fee row that P25b or P26b adds to that spec will throw "useStepUp must be used inside StepUpProvider".

Fix: wrap the fixture in `<StepUpProvider>` (one line). The hook can stay per row or move up to the table.

**M8. Test gaps:**
- `registration-payment-inbox.browser.mjs:80` checks nothing. Every row has `flags: []`, so the "Lưu ý" column already shows "—", and the cell for a null payment is never checked. Fix: give r4 a flag, or target the payment cell by column.
- `:8` uses `paymentDeadlineHours: 48`, which equals the Form.Item default, so the record-to-form mapping is not proven. A probe with 72 shows the mapping works. Fix: use 72 in the spec.
- `:96-98` only checks that the S1 sentence is absent. Fix: add a row that is PENDING, PAID, past due and has no receipt. A probe confirmed the sentence then appears.
- `:145-148` does not check that the table query after a code hit has no `filter[status]`, which is the deviation.
- `:193-197`, the settings tab, is not an F test: it passes on HEAD, and its labels come from the mock. Keep it as a smoke test, but mark it as not F in the plan.
- `:26` collects only `pageerror`, so console errors such as M1 pass unnoticed. Consider failing the test on an unexpected `console.error`.
- Unit tests are missing for `paymentActionsOf`, `approveBlockedReason` (the gate and the draw-lock order) and `feeInputFormatter`/`feeInputParser`. All are pure functions; I1 and M3 show what the gap costs.
- The spec stays at 198 lines only by packing lines of 300 to 600 characters (`:8-11`, `:20-21`, `:47`). Consider moving the mock to a `registration-payment-inbox-support.mjs`.

## Checked and correct

| Focus | Result |
|---|---|
| 1. Actions | <ul><li>Routes are `/payment/{confirm\|unconfirm\|refunded}` with body `{}`. The API parses `{ note? }`.</li><li>Toasts and dialog titles follow the spec. Titles repeat the amount and the code.</li><li>After a success, the table and the counts refetch. The OK button keeps loading until the refetch ends.</li><li>Errors show the API's Vietnamese text.</li><li>`paymentActionsOf` matches the API: no action on PAID+APPROVED; undo and refund on REFUND_NEEDED (S2).</li><li>The S1 sentence appears for a PENDING row past due with no receipt. This matches the worker sweep predicate.</li><li>A double click opens 1 dialog.</li></ul> |
| 2. Approve gate | <ul><li>`approveBlockedReason` matches the API rule: on a PENDING row, fee > 0 and no `paidAt` is the same as state ≠ PAID.</li><li>The draw lock is checked first, as in the API.</li><li>A stale 409 `PAYMENT_NOT_CONFIRMED` shows in the modal.</li></ul> |
| 3. Filters and search | <ul><li>`filter[payment]` and `filter[code]` go through the data provider. The event-wide lookup sends `filter[eventId]`, `filter[code]` and `pageSize=1`; the API accepts a page size of 1.</li><li>REFUND_NEEDED drops `status`: the merge keeps the new undefined status and removes it, so it overrides the previous PENDING filter. Verified by the spec and the probe.</li><li>The deviation where a found code replaces the default status filter: I agree with it. A late transfer after expiry, or a refund, belongs to a decided row, so the PENDING filter would show 0 rows.</li><li>The deviation of normalizing nothing on the client is acceptable, given M4.</li></ul> |
| 4. Receipt | <ul><li>`apiUrl` takes its base from config.json in `main.tsx`.</li><li>It uses the same-origin cookie.</li><li>The admin-only `tournaments.update` route matches the tab gate (`event-hub-page.tsx:90`).</li><li>The server sends `private, no-store` and CORP `same-origin`.</li><li>No blob is created, so there is nothing to revoke.</li><li>rc-image passes `onError` through. In the probe, a 404 shows "Không tải được ảnh chuyển khoản.".</li><li>The URL appears only in the admin DOM.</li></ul> |
| 5. Fee and deadline | <ul><li>A 422 `entryFeeVnd` maps onto the field.</li><li>A bulk `defaults.entryFeeVnd` 422 shows in the modal's Alert.</li><li>The list line is shown, and S5 holds: a cleared fee is sent as 0.</li><li>The deadline accepts 1..336.</li><li>Clearing the visible field triggers the required error; a value cleared while hidden is omitted.</li><li>The edit form maps both ways (probe with 72).</li></ul> |
| 6. Audit | <ul><li>All 5 action strings match the API and worker exactly.</li><li>The Vietnamese labels follow the spec.</li></ul> |
| 7. Harness | <ul><li>The `/progress` mock has the `EventProgress` shape, and `/admin/media/config` has the `UploadConfig` shape.</li><li>The spec is deterministic: due dates are relative, and each test gets its own browser context.</li></ul> |
| 8. Standards | <ul><li>Every file is under 200 lines.</li><li>Writes go through `useApiMutation`.</li><li>Styles use theme tokens; P8 `fontSizeSM` is done.</li><li>No new dependency.</li></ul> |

## Merge note
- main's P25a makes `proposedPartner` a required field of `AdminRegistrationRow`. P24b TypeScript code only uses Picks and props, and P25a changed no admin file, so typecheck should stay clean after the merge.
- The browser mocks do not have the field, but no P24b code reads it. P25b will.

## Unresolved questions
1. A whole bank-statement line pasted into the search does not find the row, because the API normalizes only spaces, dashes, case and the prefix. Should the client pull the `KMT…` code out of the line? This is a product decision.
2. Half of I2 is older code (the decision hook). Fix it now, or move it to W8?

**Status:** DONE_WITH_CONCERNS
**Verdict:** approve-with-fixes. Fix I1, I2 (the payment part) and I3 (in the table) before the merge. The minor items can go to W8.
