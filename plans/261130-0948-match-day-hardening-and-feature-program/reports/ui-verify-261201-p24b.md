# UI verify — P24b admin payment inbox, fee and deadline settings (checklist W4 §B, §C)

Checker: a separate agent, not the author. Code: the uncommitted worktree `F:/wtt-wt/p24b` (branch w4/p24b, base 682ba19), 13 files modified and 7 source files created, all under `apps/admin/src`. Bound: `apps/admin` plus `@kamito/ui-tokens` and `@kamito/shared` (checklist header). Theme: `buildAntdTheme()`. There is no `DESIGN.md`. Nothing was rendered (instruction): I read the code only.
Compared against:
- the inbox at 682ba19 (the reference, named at level 3);
- the other hub tabs (entries-tab, entry-table, entry-columns, sub-event-pills) and the sub-events list;
- the named references: temp-password-modal (Descriptions and copyable), media-upload-field:145 (Image), new-profile-review-modal:72 (warning banner);
- the admin's other row actions, lookups, Descriptions and unit inputs.

## Checklist §B (lines 31–55), §C (59–66), copy rows B and C: met, no report
**§B: the inbox and its table**
- The columns were split out: table 155 → 86 lines, columns 112 lines.
- "Thanh toán" sits between "Trạng thái" and "Thao tác". Its cell is a `Flex vertical` like the other 3 cells. It holds, in order:
  - the amount through `formatVnd`;
  - the code as `Typography.Text code copyable`, tooltips 'Sao chép' / 'Đã sao chép';
  - the state `Tag`, in a `<span>` as in the status cell;
  - "Hạn {dateTime}" as secondary text, or "Hết hạn {…}" as `warning` when AWAITING and past due;
  - "Có ảnh chuyển khoản";
  - '—' when there is no payment.
- The maps are typed like the file's own maps. Colours: AWAITING gold, PAID green, REFUND_NEEDED orange, REFUNDED and UNPAID none. UNPAID gets a tag only when the reason is PAYMENT_EXPIRED.
- The payment select comes after the status select and offers 3 options. Choosing REFUND_NEEDED clears the status filter.
- Code search:
  - written as the exported `SearchInput`, full width below md, with the placeholder "Tìm theo mã chuyển khoản";
  - placed above the pills;
  - a hit selects the pill and narrows its table;
  - the miss line has the Q2 text;
  - clearing restores the table.
- Row actions:
  - small, default-type `ConfirmActionButton`s in the existing `Space size="small" wrap`, none of them danger; "Duyệt" stays the one primary;
  - "Hủy xác nhận" also appears on REFUND_NEEDED rows (S2);
  - the dialog shows the S1 line when the row is PENDING, past due and has no receipt;
  - decided rows keep their note under the buttons;
  - writes go through `useApiMutation` with `successText`, then the table and the counts are refetched.
- The approve gate uses the existing `Tooltip title={…|undefined}`, and the draw lock comes first.
- Decision modal:
  - the summary sits under the names as `Descriptions size="small" bordered column={1}`, rows in the checklist's order;
  - rejecting a PAID row shows an inline `Alert type="warning" showIcon`, as in new-profile-review-modal.tsx:72;
  - the width stays 640.
- The receipt is the same antd `Image` as media-upload-field.tsx:145 (`alt`, `maxHeight: token.controlHeight * 3`, `objectFit: 'contain'`). Its `src` is `apiUrl(…/receipt)`. If it fails, a secondary line says so.
- Not copied: the hand-written `apiFetch` and toast. Waiver: no separate action and no note field (the body is `{}`). The 5 audit labels match the spec.

**§C: the fee and deadline fields**
- Sub-event fee: comes after "Số lượng tối đa".
  - Control: `InputNumber`, min 0, max `ENTRY_FEE_MAX_VND`, precision 0, suffix "đ", width 100% like its neighbour.
  - The `extra` is row C's text. Digits are grouped through `formatVnd` (Q3). A cleared field is sent as 0 (S5). An API field error lands on the field.
- Sub-events list: no new column. "Lệ phí: {amount}" joins the "Nội dung" secondary line, only when the fee is above 0. P8: `fontSize: 12` became `token.fontSizeSM`.
- Bulk create: "Lệ phí mặc định" comes after `SubEventRankingField` and is sent in `defaults`.
- Event deadline:
  - sits inside `{enabled && …}`, after the close row;
  - label, suffix "giờ" and `extra` as row C;
  - min and max come from `PAYMENT_DEADLINE_HOURS`;
  - the value is mapped both ways in event-form-values.ts.
- Settings: no admin code. The "Thanh toán" group is the last tab (app-setting-definition.ts:86).

**Copy, files and values**
- Every string in copy rows B and C appears as written.
- Every file is under 200 lines. Only `apps/admin` is touched.
- New code uses only theme tokens and Flex gap names. No literal was added, and every colour pair is one the family already uses.

## Differences

```
apps/admin/src/pages/event-hub/online-registration-columns.tsx:30-40   order of a PENDING row's actions
  The order is now "Duyệt" (primary) → "Từ chối" (danger) → "Đã nhận tiền" / "Hủy xác nhận", so the danger
  button is no longer last.
  Row-action sets that include a danger action put it last in 4 of 4 files:
    - sub-event-columns.tsx:113-134 (Sửa → Xóa)
    - venue-tables-section.tsx:70-87 (Sửa → Xóa)
    - catalog-row-actions.tsx:38-80 (a menu, Xóa last)
    - this inbox at 682ba19, online-registration-table.tsx:98-107 (Duyệt → Từ chối)
  §B:46-50 names the buttons but not their order, so the majority decides (level 6).
  Fix: render {payments} between the "Duyệt" Tooltip and "Từ chối". "Duyệt" keeps its place, and on an
  AWAITING row the next step sits right after the disabled "Duyệt". Severity: low.

apps/admin/src/pages/event-hub/registration-code-search.tsx:23-43 (+ components/list-filter-bar.tsx:29-42)   lookup in flight
  Nothing shows while GET …?filter[code] runs, and apiFetch allows up to 30 s for a GET. There is no spinner,
  and a second Enter starts a second request. If the older request answers last, its result wins.
  Every other search that sends a request shows it is busy:
    - the ListFilterBar searches, through the table's spinner (Refine tableProps.loading);
    - the 4 lookups that send their own request, 4 of 4 in 4 files: player-in-event-drawer.tsx:101,
      draw-entry-action-modal.tsx:133, player-lookup-select.tsx:88, results-entry-page.tsx:34.
  Fix: give SearchInput an optional `loading` prop, passed to Input.Search. To avoid the race as well, keep
  the submitted code in state, read it with useQuery (as use-player-in-event.ts:115-122 does), and pass
  isFetching. Severity: low-medium.

apps/admin/src/pages/event-hub/registration-code-search.tsx:21-39, 44-53   result line out of step with the box
  (a) The miss or error line stays after the organiser picks a pill by hand or types a new code. Only the
      next search resets `outcome`.
  (b) A miss after a hit empties the box: onClear() drops `applied`, and SearchInput resets its text to ''
      (list-filter-bar.tsx:30-31). A first miss keeps the typed text. So the line names a code the box only
      sometimes still shows.
  Family: the drawer's "not found" text lives in the Select dropdown and closes with it
  (player-in-event-drawer.tsx:88,105). ListFilterBar keeps the searched text while its filter is applied.
  Fix: show the missed code in the box (e.g. applied ?? the missed code), and clear the line when a pill is
  picked by hand or the search is cleared. Severity: low.

apps/admin/src/pages/event-hub/registration-code-search.tsx:49-52   failure line
  "Không tìm được, thử lại." ends with a period. The same string already exists without one
  (player-in-event-drawer.tsx:88), and 9 of 9 "Không … được, thử lại" strings in 7 files have none.
  The 2 lookups that show a failure also mark the control with status="error"
  (player-in-event-drawer.tsx:106, draw-entry-action-modal.tsx:136). The search box is not marked.
  Fix: drop the period. Optionally pass status="error" through SearchInput together with `loading`.
  Severity: very low.

apps/admin/src/pages/event-hub/registration-payment-summary.tsx:19   no receipt
  The value is 'Chưa có'.
  - The same Descriptions writes '—' for an empty "Trạng thái" (:16).
  - The family's Descriptions write '—' for a missing value, 3 of 3 in 2 files (contact-message-list.tsx:39 ×2,
    snapshot-preview-page.tsx:145), and the page's own cells write '—' (§B:38).
  - A bare 'Chưa có' as a value appears nowhere else: empty states say "Chưa có {noun}".
  Fix: '—'. Severity: low.

apps/admin/src/pages/event-hub/registration-payment-summary.tsx:15   transfer code
  The code is plain text. On the same page the row writes it as `Typography.Text code copyable`
  (registration-payment-cell.tsx:15). The reference dialog Descriptions writes its copyable value the same way
  (temp-password-modal.tsx:35).
  Fix: write it as the cell does. Severity: low.

apps/admin/src/pages/event-hub/registration-payment-summary.tsx:17   deadline
  "Hạn" always shows plain dateTime(dueAt). For an AWAITING row past its deadline, the row's cell says
  "Hết hạn {time}" as warning text (registration-payment-cell.tsx:23). A row with a receipt is still PENDING
  past its deadline. The modal opened from it does not mark the deadline as passed.
  Fix: reuse paymentDueText here, as Typography.Text type="warning" when overdue. Severity: low.

apps/admin/src/pages/event-hub/online-registrations-tab.tsx:47-59   where the search sits
  The event-wide search now stands between "Đã nhận {code}: n/m" (:49), the selected content's line, and the
  pills it describes. At 682ba19 that line sat directly above the pills. Q2 only settles "above the pills".
  Fix: put RegistrationCodeSearch above the two info lines. Severity: very low.

apps/admin/src/pages/event-hub/bulk-sub-event-modal.tsx:145,148-150   empty fee in bulk create
  The field opens empty while its extra says "Để 0 nếu miễn phí.". The edit modal opens on the stored fee,
  which shows "0" for a free content (sub-event-edit-modal.tsx:90). Empty is sent as 0 (:85), so nothing breaks.
  Fix: initialValues={{ format: DEFAULT_SUB_EVENT_FORMAT, entryFeeVnd: 0 }}. Severity: very low.
```

## Against something asked (not a deviation of the page)
- **registration-payment-actions.tsx:6, "Đã quá hạn chuyển khoản: …"** — the lead's text (phase spec, P23c review S1). It goes against "hết hạn" as the project's word (§A:22, U2).
  - Recount in this worktree: admin has 17 hits of "hết hạn" in 11 files, and this is the only "quá hạn".
  - The same page says "Hết hạn" in the tag, in the due line and in the audit label "Hủy đăng ký vì hết hạn chuyển khoản".
  - The P24a checker raised the same point for the client.
  - If the lead agrees: "Đã hết hạn chuyển khoản: …".
- **"Hủy xác nhận" (as asked) opens a dialog whose buttons read "Hủy" | "Hủy xác nhận".** The cancel text is fixed in the shared ConfirmActionButton (:81). okText repeating the button label is the family's way ("Rút"/"Rút", "Xóa"/"Xóa"). Flagged only.
- **"Đã nhận tiền" (as asked) sits under the tab's "Đã nhận {code}: n/m"** (accepted entries, online-registrations-tab.tsx:49). One screen uses "Đã nhận" for two things. Flagged only.
- **The inbox now has two filter regions**: the search above the pills and ListFilterBar below them (Q2 default). The entries tab has one.

## Corrections of the checklist
- **§B:52, summary row "Trạng thái".** It names the payment state, but this page uses "Trạng thái" for the registration status (column online-registration-columns.tsx:99, filter online-registration-table.tsx:25). The payment state is called "Thanh toán" (column :109, filter :26). The page follows the line, so the line is what should change: suggest "Thanh toán" for that row.
- **§B:52 / U7, "4 of 4 Descriptions… the two inside a dialog or row detail use one column".**
  - Recount at 682ba19: there are 5 files. contact-message-list.tsx:39 and player-merge-modal.tsx:106 both existed at 9fd09d4.
  - All 5 are small and bordered.
  - Of the 4 inside a dialog, drawer or row detail, 3 use one column. player-merge-modal uses `column={3}` for three counts.
  - The conclusion (one column) stands.
- **Copy row B lacks some lead strings.** The phase spec adds "Hủy xác nhận đã nhận tiền của mã {code}?", "Ghi nhận đã hoàn {amount} (mã {code})?" and the S1 line. The table should carry them.

## New copy outside the checklist's table (for a person to read)
- **"Không tìm được, thử lại."**: the code-search failure (see Differences for the period).
- **"Chưa có"**: the summary when there is no receipt (see Differences).
- **"Nhập số giờ"**: the deadline's required message. It follows the family's "Nhập số …" form (phút, ván, điểm, điểm cách biệt).
- **alt "Ảnh chuyển khoản {code}"**.
- **Bulk "Lệ phí mặc định" `extra`**: reuses the edit modal's text.

## True, but not this task's
- **One refusal, two wordings.** A stale row's 409 PAYMENT_NOT_CONFIRMED shows the API's text "Chưa xác nhận đã nhận lệ phí" in the modal (registration-approval.service.ts:39). Next to it, the tooltip says "Chưa xác nhận đã nhận tiền" (online-registration-labels.ts:97, copy row B).
  - The modal shows API messages as-is, as it does for every refusal.
  - Owner: P23c. Either the API string says "tiền", or the decision hook maps the code to the tooltip text.
- **Settings (P23's registry, packages/shared/src/payment-settings.ts):**
  - The label is "Số tài khoản nhận tiền" (:45); copy row C says "Số tài khoản".
  - The account number still gets a full keyboard on phones: the text editor has no inputMode (setting-value-editors.tsx:15-16; §C:65).
  - The §C:64 gap is closed: "Chưa chọn" is a non-empty value (:20, :39).
- **Free events.** On an event without fees, the "Thanh toán" column ('—' on every row), its filter and the code search still show. §B writes them unconditionally. This is the lead's call.

## Implementer's deviations — judgement
1. **`useApiMutation` mounted per row** (registration-payment-actions.tsx:16-23). **Accept for the UI.** Nothing visible changes: each dialog's OK button shows its own loading, and the toasts are identical.
   - Cause: the unowned fixture has no `StepUpProvider`, and `useStepUp` throws without one (step-up-modal.tsx:81). The app has the provider (app.tsx:97).
   - The workaround holds only while the fixture's rows have no `payment`.
   - Suggest that the fixture's owner add the provider (W8). The hook can then move up if wanted.
2. **No client-side normalisation; the miss line shows the trimmed, upper-cased input.** **Accept.** The API normalises (registrations-query.service.ts:37-39).
   - Optional: display and send `normalizePaymentCode(text) ?? text.trim().toUpperCase()` (shared, registration-payment.ts:45).
   - The box and the line would then show "KMT7F3K9Q" the way the cell does, not "KMT 7F3K-9Q".
3. **A found code replaces the default status=PENDING filter.** **Accept.** It is needed for the success criterion: without it, a paid or decided row found by code would be hidden behind "Chờ duyệt". Clearing re-keys the table to the default, and the empty status select is true to the filter.
4. **Fee digits grouped through `formatVnd` minus the unit; clearing gives 0.** **Accept.** This is the Q3 default ("through the shared helper"). The suffix carries "đ", as in 6 of 6 unit inputs (§C:59). S5 is met.
5. **Deadline `initialValue` 48 and a required rule.** **Accept.** It goes against §C:62 ("the default of 48 comes from the API").
   - The value is the shared constant the API validates with (event-dtos.ts:66-67), and the column also defaults to 48.
   - Without it, the create form would open empty.
   - In the edit form, the stored value still wins over the Form.Item `initialValue`.
   - The "leave unchanged" mapping (event-form-values.ts:40-41) now applies only when the window is off and the field is unmounted.
6. **Test-harness notes.** **Not judged**: no UI.
- **Unlisted choices:** the payment buttons after "Từ chối", 'Chưa có', and the failure line with its period (see Differences).
- **Claims checked:** 13 files modified and 9 created (7 source, 2 tests), all under 200 lines, no unowned file touched. All hold.

## Checked by reading
- **P24b sources:** the full diff and the full text of all 20 source files. For the 2 test files, only the case list.
- **The reference:** the inbox at 682ba19 (table, tab, modal).
- **Family and context:**
  - entries-tab, entry-table, entry-columns, entries-toolbar, sub-event-pills, sub-event-columns, the bulk and edit modals, sub-event-format-fields and sub-event-ranking-field;
  - event-registration-window-field and event-form-values;
  - ConfirmActionButton, useApiMutation, apiUrl, list-filter-bar, use-online-registrations;
  - temp-password-modal, media-upload-field:145, new-profile-review-modal:72;
  - every admin Descriptions (5 files), every copyable (3), every `Input.Search` (3), every `InputNumber suffix=` (8);
  - every "thử lại" string, the required-rule messages, the lookups' loading and failure handling (4 files), every row-action set with a danger action (4 files), and every `role="status"` / `role="alert"` (8 files).
- **Shared and API:** registration-payment.ts (`formatVnd`, the constants, `normalizePaymentCode`), the admin contract, payment-settings.ts and the settings groups, registrations-query.service (filter keys, code match), registration-approval.service (the 409 text), event-dtos (deadline bounds), the data provider's page keys.
- **Theme:** tokens.ts and antd-theme.ts. No project stylesheet is loaded by these pages; antd styles through CSS-in-JS.
- **Standards:** docs/code-standards.md (naming, file size, admin request and write rules, frontend).

## Not evaluated
- **What only rendering shows:**
  - the width of the new column and the table's horizontal scroll;
  - how 3 small buttons wrap at 390 px;
  - the Descriptions and the 96 px receipt inside the 640 px modal;
  - caret behaviour while the fee formatter regroups digits as the user types;
  - how the code search and the pills sit on a phone.
- **antd internals.** These live in node_modules, which the repo's scout hook blocked:
  - the default colorWarning, colorTextDescription and colorError, and the Tag preset colours, so ratios were not computed;
  - the copy button's name and size;
  - whether the Image preview can be reached from the keyboard.
  - No accessibility standard is named (no DESIGN.md; tokens.ts:6 has a 4.4:1 comment, not a rule). Every pairing and control is one the family already uses, so contrast, focus, target size and keyboard reach were compared with the family only.
- **Behaviour at run time:** where focus lands after a confirm when the clicked button is replaced by the row's new state (the family behaves the same); screen-reader output of the role=status and role=alert lines.
- **The real API:** the receipt through the same-origin cookie, and `filter[code]` / `filter[payment]` against the database. I ran no tests (the implementer reports unit 4/4 and browser 5/5) and did not render the generic settings page.
- **The whole set:** not compared. §B and §C get more work in P25b (the modal's partner block) and P26b (answers, export), so the end-of-kind comparison belongs after those. No earlier checker report exists for §B or §C.

Cost (estimates):
- pages compared: 1 hub tab (table, columns, cell, actions, search, modal, summary, receipt), 4 form regions (sub-event edit modal, bulk modal, sub-events list cell, event registration window), and the audit labels;
- about 55 project files opened, most partially, 5 of them plan or report files; about 25 more seen only through search hits;
- about 45 searches, 1 of them blocked (node_modules);
- 7 skill files read (verifying, conventions, values, decisions and accessibility SKILL files, plus contrast.md and design/reading.md);
- no subagents.

## Unresolved questions
1. Should the payment buttons move between "Duyệt" and "Từ chối", so the danger button stays last?
2. Should the code search show a busy state (and avoid the race), and should its line stay in step with the box?
3. Should the summary row be called "Thanh toán" instead of "Trạng thái"? This changes the checklist line.
4. Should the S1 text say "hết hạn" instead of "quá hạn"?
5. Should the PAYMENT_NOT_CONFIRMED refusal and the tooltip agree on "tiền" or "lệ phí"? This is P23c's string.
6. On free events, should the payment column, filter and code search be hidden?

**Status:** DONE_WITH_CONCERNS
**Summary:** Every line of §B (31–55), §C (59–66) and copy rows B and C is met in the code. The Q1 pieces, the Q2 and Q3 defaults, P8, S1, S2, S5 and the waiver are as answered. The differences lie beyond the items and are all low. On a PENDING row the payment buttons follow the danger "Từ chối", while 4 of 4 row-action sets put the danger action last. The code search shows no busy state (4 of 4 lookups do) and can race, and its line falls out of step with the box. Its failure text adds a period the project's identical string lacks. The modal summary writes the empty receipt as 'Chưa có' (the family writes '—'), shows the code as plain text, and does not mark a passed deadline. The search sits between the selected content's line and the pills. Bulk create opens the fee empty. Implementer deviations 1–5 are accepted; 6 (test harness) was not judged. Against the lead's text: S1 says "quá hạn" where the page says "hết hạn". Nothing was rendered, and antd's internals could not be read.
