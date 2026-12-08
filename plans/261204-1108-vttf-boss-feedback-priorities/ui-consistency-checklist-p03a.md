# UI consistency checklist, phase 03a (national ID field, player-only import)

Read 2026-12-07 from the code in `apps/admin/src`; the code wins if a line and the code disagree. Bound for every count: `apps/admin/src/resources`, `apps/admin/src/pages`, `apps/admin/src/components`. Three kinds of screen are touched, so there are three checklists.

## A. "Số CCCD" block of the player edit page against the sections that write through their own endpoints, from `player-unit-history-section.tsx` (the one section of this kind in `player-edit.tsx`)

- [ ] holder: an antd `Card title="..."` placed under the player form inside the `div` with `marginTop: token.margin` in `player-edit.tsx`, because the number is written through its own endpoints, not by the form's save button (the unit section does the same); width follows the form (`PLAYER_FORM_MAX_WIDTH`, 1 of 1 sibling sections)
- [ ] visibility: the block is rendered only when the player record carries the `identity` key (the API sends it only to roles that may see personal data, same rule as phone and email, which `PlayerFormFields` hides with `showPrivate`); a RESULTS_OPERATOR sees no block at all, not even the masked form (lead decision)
- [ ] masked text: `••••••••1234` as plain text (antd `Typography.Text code`), "Chưa có số CCCD" in `type="secondary"` when empty; no table, no tag
- [ ] write access: "Đổi CCCD" input and buttons are hidden unless `useCan({ resource: 'players', action: 'update' })`, and for a merged profile (the same `readOnly` flag the unit section takes)
- [ ] reveal access: "Xem đầy đủ" shown only with `useCan({ resource: 'players', action: 'viewIdentity' })` (a new action in the shared matrix); the call goes through `useApiMutation` with `stepUp: true` (the `StepUpProvider` modal asks for the password; 10 of 10 step-up writes use `useStepUp` or `stepUp:`), `toastErrors: false` and the failure text shown inline
- [ ] reveal behaviour: the 12 digits show for 30 seconds in the same place, then go back to the masked text; the timer is cleared on unmount and on a new reveal; the number is never put in a form field, a query cache key, the URL or `console`
- [ ] write path: `useApiMutation` with `call: PUT /admin/players/:id/identity`, `successText`, `toastErrors: false`; 409 `IDENTITY_DUPLICATE` and 400 `CCCD_INVALID` show under the input (`Typography.Text type="danger" role="alert"`, input `status="error"`, `aria-invalid`), as the entry unit cell does; 503 `IDENTITY_NOT_CONFIGURED` shows an `Alert type="warning"` in the card instead of the input; any other failure is a `message.error`
- [ ] clear: "Xóa CCCD" through `ConfirmActionButton` (`danger`, `okText="Xóa"`), the way "Xóa" of a unit row does
- [ ] after a write: refetch the player record (`query.refetch`) so the masked text is the server's; the input is emptied
- [ ] input: `Input` with `maxLength`, `inputMode="numeric"`, `autoComplete="off"`, label "Số CCCD mới (12 số)", no `name` shared with the form; the value is not stored anywhere else
- [ ] not copied from the unit section: its table, modal and date pickers

## B. "Import hồ sơ VĐV" toolbar action and modal against the players list header and the modal-with-form family, from `player-list.tsx` and `player-merge-modal.tsx`

- [ ] header: the action goes in `headerButtons` of the Refine `List`, next to `CreateButton` ("Thêm VĐV"), both inside `CanAccess resource="players" action="create"` (the API needs `players.create` for a PLAYERS job); wrapped in `Space`
- [ ] button: antd `Button` with `icon={<UploadOutlined />}` ("Nhập từ Excel" in `entries-toolbar.tsx` is the same icon), label "Import hồ sơ VĐV", default type
- [ ] modal: antd `Modal` with `footer={null}` (the wizard has its own controls), `destroyOnHidden`, `onCancel`, `title`, `width` from a named constant; opened/closed by state in the list file (as `PlayerMergeModal`)
- [ ] content: a `Flex vertical gap={token.margin}`: "Tải file mẫu" `Button icon={<FileExcelOutlined />} href={apiUrl('/admin/imports/template?kind=PLAYERS')}`, a short `Typography.Paragraph type="secondary"` on the columns and the 12-digit rule, then `ImportUploadStep kind="PLAYERS"`
- [ ] result: `onJobCreated` closes the modal and navigates to `/imports/:id` (`useNavigate`), where the existing `ImportDetailPage` follows the job; the job id is not kept in the list's URL
- [ ] the wizard keeps one copy of its upload logic: `ImportUploadStep` takes a `kind` prop (default ENTRIES, `eventId` only for ENTRIES) instead of a second component (DRY)

## C. Import detail, preview table and history for the job that has no event, from `import-detail-page.tsx`, `import-job-panel.tsx`, `import-preview-table.tsx`, `import-list.tsx`

- [ ] back link: `BackLink` goes to `/players` ("Danh sách VĐV") for a PLAYERS job and to the event's entries for ENTRIES (1 of 1 back link on the page)
- [ ] done action: `doneAction` link "Xem danh sách VĐV" (to `/players`) for PLAYERS; the "AWAITING_UPLOAD" hint text no longer sends the operator to an event tab
- [ ] preview columns by kind: PLAYERS shows "Dòng", "Trạng thái", "VĐV" (code, name, year; the decision select is the same `ImportRowDecisionSelect`), "Đơn vị", "CCCD" (masked `••••••••1234` only when the API sent `cccdLast4`), "Ghi chú kiểm tra"; the "Mã nội dung" and "Vòng / suất / hạt giống" columns are for ENTRIES only
- [ ] decision select: unchanged; a PLAYERS row reuses `data.players[0]` with `action === 'NEEDS_CONFIRM'` (the API keeps that shape on purpose)
- [ ] history list: the "Giải" cell shows the event link for ENTRIES and plain text "Hồ sơ VĐV" for PLAYERS; a "Loại" filter is not added (YAGNI, `kind` filter exists in the API only)
- [ ] row status chips, tabs, `StatusTag`, `ImportSummaryChips`, commit bar and revalidate button are not changed
- [ ] types: `ImportJob.kind`, `eventId: string | null`, `event: {...} | null`; every reader of `job.event` / `job.eventId` handles null (search with `rg "job\.event"` over the three folders)

## D. Audit labels

- [ ] two labels in `audit-log-labels.ts` next to `player.unit.*`: `player.identity.set` "Cập nhật CCCD", `player.identity.reveal` "Xem số CCCD đầy đủ" (entries of that map are `'action': 'Vietnamese text'`, no dev words)

## Words

- [ ] Vietnamese only, no "CCCD" explanation in English, no developer terms (no "hash", "ciphertext", "kind"); the masked form uses U+2022 bullets from `maskCccd` of `@kamito/shared`, never a hand-typed copy
