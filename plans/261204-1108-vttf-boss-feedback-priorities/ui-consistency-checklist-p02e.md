# UI consistency checklist - phase 02e

Written by hand from the code (no skill run), read 2026-12-06. Four regions are touched; counts are taken over the files named in each block. The code wins over this copy.

## 1. Sub-event edit modal, team-only fields - from sub-event-edit-modal.tsx, 2 members of 2 candidates in apps/admin/src/pages/event-hub (sub-event-edit-modal.tsx, bulk-sub-event-modal.tsx; the bulk modal sets defaults only and is outside this phase)

Search: `<Switch`, `<InputNumber`, `extra=` over apps/admin/src/pages/event-hub/sub-event-edit-modal.tsx and sub-event-format-fields.tsx.

- [ ] holder - the modal's own antd Form, vertical layout, fields as `Form.Item` with `name` and `label` - 1 of 1 form in the file
- [ ] new switch "Bốc thăm bên A-B-C / X-Y-Z từng trận" - `Form.Item valuePropName="checked"` wrapping `<Switch>`, with an `extra` sentence, like hasThirdPlaceMatch (hasQualifying carries no `extra`) - 1 of 2 switches in the file with an `extra`; shown for team sub-events only (`team`, as the tie format select and the ranking-list field are gated) - 3 of 3 gated fields
- [ ] switch locked state - `disabled={readOnly}` (loading overview or any draw), extra text switches to "Đã khóa vì nội dung đã có bốc thăm." while locked and says "Tắt: đội ghi trước luôn là A-B-C. Khóa khi nội dung đã có bốc thăm." otherwise, the sentence pattern hasThirdPlaceMatch uses - 1 of 1 switch with a lock sentence; `readOnly` is what the other rule fields (hasQualifying, format) use, 3 of 3
- [ ] new number field "Số VĐV tối đa mỗi đội" - `InputNumber` with `precision={0}` and `style={{ width: '100%' }}`, min from the preset, max from the shared limit, `placeholder` "Theo thể thức ({max})" - 2 of 2 InputNumber in the modal carry precision 0 and width 100%; the placeholder is as asked (0 of 25 InputNumber in the app use allowClear; the installed antd InputNumber has no clear button, so emptying the field yields null, saved as "Theo thể thức") - level 1, the phase file
- [ ] number field state - never locked by a draw (the API keeps it editable), so no `disabled` - as asked; the API's 409 TEAM_ROSTER_MAX_TOO_LOW arrives as a field error through the modal's existing `form.setFields` path - 1 of 1 submit path
- [ ] helper text - `extra` plain sentence ending in a full stop - 6 of 6 `extra` in the modal, all plain sentences ending in a full stop
- [ ] order - the two fields go right after the tie format select (inside SubEventFormatFields' neighbour, in the modal body after it), before "Số lượng tối đa" - level 1 (grouped with the other team rule), no convention
- [ ] not copied from hasQualifying: its "not team" gate - these two are the opposite gate (team only)

## 2. Tie drawer: lot picker above the line-up columns - from tie-lineup-editor.tsx and the abandon modal's winner picker, 2 members (match-abandon-modal.tsx winner radio; the line-up columns)

Search: `<Radio` over apps/admin/src (12 hits in 7 files); `Alert type="info" showIcon` over apps/admin/src/pages/results (10 hits).

- [ ] holder - a `Flex vertical gap="small"` block placed first inside the line-up editor, under the "Thứ tự thi đấu" title, above the two columns - the editor's own root is `Flex vertical gap="small"`, 1 of 1
- [ ] choice - `Radio.Group` with one `Radio` per team showing the team name (`names[side]`), values 1 and 2, vertical `Space` - the abandon modal's winner picker is the one precedent for choosing a match side, 1 of 1 (the other Radio.Groups choose enums)
- [ ] label - `Typography.Text strong` "Đội chọn A-B-C" above the radios, as the abandon modal labels "Bên thắng" - 1 of 1
- [ ] action - `Button type="primary"` "Lưu kết quả bốc thăm", `disabled` until a side is picked and different from the saved one, `loading={busy && picked !== saved}` - the line-up column's save button (`busy && dirty`), 1 of 1, same label style ("Lưu ...")
- [ ] locked state - once a line-up row exists (`tie.sidesLocked`) or the tie is not editable: plain `Typography.Text` "{team} đánh A-B-C" and no radios, as a locked slot shows its player name as text - the editor's read-only columns, 1 of 1
- [ ] before the lot - an info Alert "Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu" (no full stop, like the sibling Alerts), shown only while the viewer may edit (`editable`), as the drawer's 4 precondition Alerts are hidden once the tie is official; the line-up Selects are read-only until the lot is saved - the drawer's info Alerts (`Alert type="info" showIcon message=...`), 10 of 10 in pages/results
- [ ] no lot, viewer cannot edit - plain `Typography.Text` "Chưa có kết quả bốc thăm bên A-B-C", no radios and no Alert - the locked-state text of the picker, 1 of 1
- [ ] unsaved line-up picks - the picker keeps its label and radios but shows a disabled control + reason line ("Lưu hoặc bỏ thứ tự đang chọn trước khi đổi bên A-B-C") while a column is dirty, so a lot change cannot orphan a pick - from the code review (M3); the permanent lock keeps the text form
- [ ] column letters - the A-B-C slots follow `sideSlots(preset, side, tie.abcSide)`; the letter Tag, Select and aria-labels stay as written - the shared helper, as the API uses it
- [ ] write path - a `setSides` on the shared `useTieActions` mutation (PUT, versioned, same toast and conflict handling as the line-up) wired from the drawer body with its `base` version - 1 of 1; this needs a one-line prop in tie-drawer-body.tsx, which the phase lists as untouchable (flagged in the report)
- [ ] not copied from the abandon modal: its modal shell and its default selection (the lot has no default; the picker starts empty until saved)

## 3. Roster modal "full" line - from team-roster-modal.tsx, 1 member

- [ ] limit - `effectiveRosterMax(format, subEvent.teamRosterMax)` replaces `format.maxPlayers` in the hint "Cần {min}–{max} VĐV theo thể thức." and the full line "Đã đủ {max} VĐV." - the same two spots, 2 of 2; `teamRosterMax` arrives through `SubEventRecord` (which `EntrySubEvent` extends); the hint says "theo nội dung" when the override is set
- [ ] full line - unchanged `Typography.Text type="secondary"` with `role="status"` and focus move - 1 of 1

## 4. Print sheet of a tie - from tie-sheet-rubbers.tsx, 1 member (the sheet component)

Search: `styles.sheetNote` over apps/admin/src/pages/event-hub.

- [ ] note line - `<p className={styles.sheetNote}>` "Bên A-B-C: ☐ {đội 1} / ☐ {đội 2}" under the order line, shown only when the sheet has `abcPending` - the two existing note lines use the same element and class, 2 of 2
- [ ] paper units - no new CSS value: the line reuses the note class, so sizes stay the sheet's named properties
- [ ] data - `Sheet.abcPending?: boolean` optional, like `rubbers?` (older payloads lack it)

Left out: colour and spacing through the theme (no literal introduced in any block), and keyboard order (antd's own Radio and Switch).
