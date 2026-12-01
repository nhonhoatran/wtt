# Phase 24b — Admin inbox with payment state, fee and deadline settings (Group M)

<!-- Updated: Validation Session 3 (2026-12-01) - user: Q7 A (SearchInput export and the listed extractions) and Q8 A (code search above the sub-event pills; fee digit grouping; P8) - conditional steps below are required -->

**Status: completed (f4f9b9e)** · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-24b-admin-payment-inbox-and-fee-settings.md`
Blocked by: P23a (K), P23c (L: organizer API). Parallel with: P24a, P25a. Sole owner of `apps/admin/**` in M.

## Related Code Files
- **Create:** `apps/admin/src/pages/event-hub/{online-registration-columns.tsx, registration-payment-cell.tsx, registration-payment-actions.tsx, registration-payment-summary.tsx, registration-receipt-preview.tsx, registration-code-search.tsx, use-registration-payment.ts}`, tests `apps/admin/test/registration-payment-labels.test.mjs`, `apps/admin/test/browser/registration-payment-inbox.browser.mjs`
- **Modify:**
  - inbox: `pages/event-hub/{online-registration-table.tsx (155 → ~110), online-registration-approve-modal.tsx (79), online-registration-labels.ts (74), online-registrations-tab.tsx (68)}`;
  - fee: `pages/event-hub/{sub-event-edit-modal.tsx, sub-event-labels.ts, sub-event-columns.tsx, bulk-sub-event-modal.tsx}`;
  - deadline: `resources/events/{event-registration-window-field.tsx, event-form-values.ts, event-labels.ts}`;
  - `resources/audit-logs/audit-log-labels.ts` (5 actions); conditional (Q7) `components/list-filter-bar.tsx` (export `SearchInput`).
- **Delete:** none
- **Must not touch:** `apps/api/**`, `apps/client/**`, `packages/**`, `pages/settings-*` (the generic page renders the new group as is, checklist §C:63), `docs/**`.

## Context Links
- UI checklist W4 §(B) lines 31–55, §(C) lines 59–66, its Q1–Q3 (asked as user Q7/Q8), P8, copy rows B and C (binding here).
- Today: tab `online-registrations-tab.tsx:15-67`; table `online-registration-table.tsx:39-155` (actions `:93-111`, draw-lock tooltip `:99-103`, filter bar `:32,137-139`); modal `online-registration-approve-modal.tsx:23-79`; hand-written fetch `use-online-registrations.ts:37-65` (not copied; new writes use `useApiMutation`); `apiUrl` `api/api-url.ts:8`; sub-event modal fields `sub-event-edit-modal.tsx:87-103`; bulk defaults `bulk-sub-event-modal.tsx:78-83`; window field `event-registration-window-field.tsx:33-65`; form mapping `event-form-values.ts:30-75`.
- Contract from P23a/P23c (copied):
```ts
AdminRegistrationRow += { payment: null | { feeVnd: number; code: string; dueAt: string; state: 'AWAITING'|'PAID'|'REFUND_NEEDED'|'REFUNDED'|'UNPAID';
  paidAt: string|null; paidBy: string|null; receipt: { uploadedAt: string } | null; refundedAt: string|null; refundedBy: string|null };
  cancelReason: 'REGISTRANT'|'PAYMENT_EXPIRED'|null }
POST /admin/registrations/:id/payment/{confirm|unconfirm|refunded} body { note? } → 200 { data: { id, state, … }, alreadyConfirmed? }
GET  /admin/registrations/:id/receipt → image (private, no-store, same-origin cookie)
GET  /admin/registrations?filter[eventId]&filter[subEventId]?&filter[status]?&filter[payment]=AWAITING|PAID|REFUND_NEEDED&filter[code]=…
approve 409 PAYMENT_NOT_CONFIRMED · reject → data.refundNeeded · sub-event body entryFeeVnd (0..50 000 000; 422 fields.entryFeeVnd PAYMENT_ACCOUNT_MISSING)
event body paymentDeadlineHours (1..336, default 48) · formatVnd(amount, 'vi') → '150.000 đ' · PAYMENT_FILTER_VALUES
```

## Overview
Priority P1. Effort M (~2 d). The organizer works the money in the place they already review registrations: a "Thanh toán" column, one-click confirm (with a confirm dialog), undo, refund tracking, a code search for bank-statement lines, and the receipt in the decision modal. Fee per sub-event and payment deadline per event are set in the forms they belong to. Bank account settings need no UI code (generic "Thanh toán" tab).

## Key Insights
- The table is 155 lines → columns move to `online-registration-columns.tsx` first (§B:31); payment pieces live in their own files.
- One primary button per row stays "Duyệt" (W1); payment actions are small default `ConfirmActionButton`s (§B:46-50); "Duyệt" is disabled until PAID, reason in the existing tooltip, the draw lock first (§B:51).
- The receipt `<img>` uses `apiUrl(...)` on the same origin, so the session cookie authenticates it; no blob fetch (§B:53).
- `REFUND_NEEDED` rows are decided rows: choosing that payment filter clears the default `status=PENDING` filter (the API ANDs filters).
- Fee input groups digits through `formatVnd` (Q8 default yes); server field errors already map onto fields in the modal (`sub-event-edit-modal.tsx:64-65`).

## Requirements
- Column "Thanh toán" after "Trạng thái" (§B:32): `Flex vertical`: amount (`formatVnd`); code `Typography.Text code copyable` (tooltips "Sao chép"/"Đã sao chép"); state `Tag`; secondary "Hạn {dateTime(dueAt)}", or `type="warning"` "Hết hạn {…}" when AWAITING and past due; secondary "Có ảnh chuyển khoản" when `receipt`; `payment === null` → "—".
- Maps in `online-registration-labels.ts` (§B:39-43): AWAITING "Chờ chuyển khoản" `gold` · PAID "Đã thanh toán" `green` · REFUND_NEEDED "Cần hoàn tiền" `orange` · REFUNDED "Đã hoàn tiền" (no colour) · UNPAID: "Hết hạn" (no colour) when `cancelReason === 'PAYMENT_EXPIRED'`, else no tag. `PAYMENT_STATE_OPTIONS` = the 3 filter values.
- Actions (§B:46-50), `ConfirmActionButton size="small"`, `useApiMutation` with `successText`, then refetch table + counts:
  - "Đã nhận tiền" (AWAITING): title "Xác nhận đã nhận {amount} (mã {code})?", toast "Đã xác nhận nhận tiền";
  - "Hủy xác nhận" (PAID and PENDING, and REFUND_NEEDED rows to undo a mistaken confirm — P23c review S2): title "Hủy xác nhận đã nhận tiền của mã {code}?", toast "Đã hủy xác nhận"; when the row is PENDING, past its due time and has no receipt, the dialog adds "Đã quá hạn chuyển khoản: đăng ký sẽ tự hủy trong vài phút sau khi hủy xác nhận." (P23c review S1);
  - "Đã hoàn tiền" (REFUND_NEEDED): title "Ghi nhận đã hoàn {amount} (mã {code})?", toast "Đã ghi nhận hoàn tiền".
- Approve gate tooltip "Chưa xác nhận đã nhận tiền"; a 409 `PAYMENT_NOT_CONFIRMED` from a stale row shows in the modal like other refusals.
- Filter (§B:44): `ListFilterBar` select `payment` placeholder "Thanh toán" after status.
- Code search (Q8 default, §B:45): `registration-code-search.tsx` above the pills, `SearchInput` placeholder "Tìm theo mã chuyển khoản"; event-wide `filter[code]` → on a hit select that sub-event pill and pass `code` to its table as a permanent filter; no hit → "Không có đăng ký nào có mã {code}."; clearing restores the table. **If Q8 moves it into each table**, the search is a `ListFilterBar` `search` field inside each table instead. **If Q7 declines the export**, write an `Input.Search` with a named width constant.
- Modal (§B:52): `RegistrationPaymentSummary` under the names: `Descriptions size="small" bordered column={1}` rows Lệ phí · Mã chuyển khoản · Trạng thái · Hạn · Ảnh chuyển khoản (`RegistrationReceiptPreview`: antd `Image`, `alt` with the code, `maxHeight: token.controlHeight * 3`, `objectFit: 'contain'`, onError → secondary "Không tải được ảnh chuyển khoản."). Rejecting a PAID row: inline `Alert type="warning" showIcon` "Đăng ký này đã thanh toán {amount}. Từ chối sẽ chuyển sang Cần hoàn tiền.".
- Fee (§C:59-61): modal `Form.Item name="entryFeeVnd" label="Lệ phí"` after "Số lượng tối đa", `InputNumber min={0} max={50000000} precision={0} suffix="đ"` (a cleared input is sent as 0, never `null` — P23c review S5), extra "Mỗi VĐV với nội dung đơn, mỗi cặp với nội dung đôi. Để 0 nếu miễn phí."; list: fee > 0 joins the "Nội dung" secondary line "Lệ phí: {amount}"; bulk: "Lệ phí mặc định" after `SubEventRankingField`, sent as `defaults.entryFeeVnd`. P8: `sub-event-columns.tsx:29` `fontSize: 12` → `token.fontSizeSM`.
- Deadline (§C:62): inside `{enabled && …}` after the close row: `Form.Item name="paymentDeadlineHours" label="Hạn chuyển khoản"` `InputNumber min={1} max={336} precision={0} suffix="giờ"`, extra "Tính từ lúc gửi đăng ký; chỉ áp dụng cho nội dung có lệ phí."; mapped both ways in `event-form-values.ts`.
- Waived entries (lead decision, P23c review): BTC presses "Đã nhận tiền"; the audit keeps who and when. No separate action and no note field (YAGNI).
- Audit labels: `registration.receipt.upload` "Gửi ảnh chuyển khoản", `registration.payment.confirm` "Xác nhận đã nhận lệ phí", `registration.payment.unconfirm` "Hủy xác nhận lệ phí", `registration.payment.refund` "Ghi nhận đã hoàn lệ phí", `registration.expire` "Hủy đăng ký vì hết hạn chuyển khoản".
Non-functional: files < 200 (table, modal, window field stay under); theme tokens only; no new dependency.

## Implementation Steps
1. Extract columns; labels/maps + unit test.
2. `use-registration-payment.ts` (3 mutations) + payment cell + actions; approve gate.
3. Payment filter (+ REFUND_NEEDED clears status); code search (+ conditional `SearchInput` export).
4. Summary + receipt preview + reject warning in the modal.
5. Fee field (modal, list line, bulk); deadline field + mapping; audit labels; P8.
6. Browser test (routes mocked, 390 + 1440); ui-consistency verifying; manual check against the real API (P23c) once.

## Tests (F = must fail on HEAD)
- Unit `registration-payment-labels.test.mjs`: **F** every state has a label; colours as listed; **F** due text "Hạn …" vs "Hết hạn …".
- Browser `registration-payment-inbox.browser.mjs` (Playwright routes): **F** column renders amount/code/tag; **F** "Duyệt" disabled with the payment tooltip on AWAITING; **F** confirm dialog text + POST `/payment/confirm` + refetch; **F** "Hủy xác nhận" on PAID; **F** "Đã hoàn tiền" on REFUND_NEEDED and the filter drops `status`; **F** code search selects the pill / shows the no-hit line; **F** modal summary requests `/api/v1/admin/registrations/<id>/receipt`; **F** reject warning on PAID; **F** fee field shows the API field error; **F** deadline field appears with the window switch; **F** settings page has a "Thanh toán" tab with 3 fields.
- Regression: `pnpm --filter @kamito/admin test`, existing event-hub browser specs, `player-in-event-console.browser.mjs`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/registration-payment-inbox.browser.mjs
node --test --test-concurrency=1 apps/admin/test/browser/*.browser.mjs
```
No DB needed (routes mocked); run browser specs one at a time on a quiet machine.

## Todo List
- [x] F tests red on HEAD · [x] columns split + maps · [x] actions + gate · [x] filter + code search · [x] modal summary + receipt · [x] fee + deadline fields · [x] audit labels · [x] browser + ui verifying

## Success Criteria
- From a bank-statement line, the organizer finds the registration by code in one search, confirms it with one dialog, and approves it; refund-needed rows are listable and closable.
- Fee and deadline are set where the organizer already edits sub-events and the registration window.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Misclick confirms the wrong row | M×M | Dialog repeats amount + code; undo while pending |
| Receipt image blocked by headers | L×M | Same-origin cookie; CORP same-origin matches; onError line |
| Table/modal pass 200 lines | M×L | Extractions listed above (Q7) |

## Security Considerations
- Actions hidden without `tournaments.update` (API enforces); the receipt shows only inside the authenticated admin; no receipt URL is copied or logged.

## Next Steps
- P25b and P26b extend the modal and table next. Docs after M: `online-registration.md` (inbox), admin user guide notes.

## Unresolved questions
- None for the user. Validation Session 3: Q7 A, Q8 A.
