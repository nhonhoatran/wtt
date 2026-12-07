# UI consistency checklist, phase 03b (membership list and "Hội viên" section)

Read 2026-12-07 from the code; the code wins if a line and the code disagree. Bound for every count: `apps/admin/src/{resources,pages,components}` and `apps/client/src/components/account`. Done by hand (the skill is not callable in this session) from sibling pages.

## A. Admin `/memberships` against the inbox list `player-claim-list.tsx` (+ `player-claim-actions.tsx`, `player-claim-decision-modal.tsx`) and the selectable table `entry-table.tsx`

- [ ] holder: Refine `List title="Hội viên"` (4 of 4 inbox lists), `useTable` with `syncWithLocation`, `pagination.pageSize` from `useListPageSize()`, `tableScroll` from `useTableScroll()`; resource `memberships` registered in `app.tsx` next to `player-claims` with `list` only
- [ ] filter bar: `ListFilterBar` with a `search` field `q` ("Tìm theo tên hoặc mã VĐV") and a `select` for `status` (Đã đóng / Miễn / Chờ đóng / Chưa đóng); the year is a standalone antd `Select` (current year -2..+2, default current) written to the `year` filter; every change returns to page 1 (`setCurrentPage`)
- [ ] code search: its own `Input.Search` via the exported `SearchInput` ("Tìm theo mã chuyển khoản"), text pasted from a bank line is reduced to the first membership code with a pure helper (same behaviour as `paymentCodeFromText`); the value goes to the `code` filter, so no second query layer
- [ ] columns: Mã VĐV, Họ tên (link `/players/:id/edit` as `PlayerCell`), Trạng thái (`StatusTag` with `labels`/`colors` maps: Đã đóng green, Miễn blue, Chờ đóng gold, Chưa đóng default), Số tiền (`formatVnd(.., 'vi')`), Ngày đóng (`dateTime`-style), Ghi chú, Thao tác
- [ ] actions: antd `Button size="small"` in `Space size="small" wrap`: "Đã nhận tiền" (primary), "Miễn phí" (note modal, required 3+ chars), "Hoàn tác" (danger). Each confirms: paid and undo through `ConfirmActionButton`, waive through a `Modal` with a required `Input.TextArea` as `PlayerClaimDecisionModal` does; hidden unless `useCan({ resource: 'tournaments', action: 'update' })` (the registration-payment confirm permission, lead decision)
- [ ] writes: `useApiMutation` with `toastErrors: false` where a modal is open (error as `Alert` inside), `invalidate: [['data']]`, `successText`
- [ ] bulk: `rowSelection` with `preserveSelectedRowKeys: true` as `entry-table.tsx`; a bar above the table (`Flex`, `Typography.Text` count, "Đã nhận tiền (n)", "Miễn phí (n)" buttons), limit 200 shown as text; cleared after success and when year/filters change
- [ ] words: Vietnamese only, no developer terms; "Chưa đóng" = no row, "Chờ đóng" = code issued, not yet confirmed
- [ ] menu: item "Hội viên" in the `players` group of `menu-groups.ts` with `resource: 'tournaments', action: 'update'` (same gate as the page), icon from the existing import list
- [ ] audit labels: 4 labels in `audit-log-labels.ts` next to `player.identity.*`

## B. Client `/account` "Hội viên" section against `my-registrations-section.tsx`, `registration-payment-panel.tsx`, `cancel-registration-form.tsx`

- [ ] holder: `<section aria-labelledby>` with `styles.section`, `h2.section-title`, `ul.list` of `article.card`, `h3.name`, meta lines `p.meta` (1 of 1 sibling sections: the same markup), placed after "VĐV của tôi"
- [ ] pill: shared `StatusPill` (tone from a new `membershipStatusTone`: PAID/WAIVED official, PENDING pending, NONE scheduled)
- [ ] payment block reuses `PaymentQr`, `CopyButton`, `Value` markup of the registration panel; to avoid copying 40 lines the bank/QR block is exported from `registration-payment-panel.tsx` as `TransferDetails` and reused (copy keys: the membership section passes `copy.registrations.payment`-shaped labels)
- [ ] request button: a form with `useAuthAction` + `AuthFormMessages` + `router.refresh()` on success (as `CancelRegistrationForm`), button `btn-outline` with `styles.button`, label "Lấy mã chuyển khoản"
- [ ] errors: section-only `AuthFormMessages` (never page-level); 409 codes map through `account.errors` copy
- [ ] section hidden when the visitor owns no player, or the fee is 0 and no row exists (the API returns an empty `data`); the loader failure only empties this section (like matches)
- [ ] vi/en keys under `account.membership.*`, same key set in both files
