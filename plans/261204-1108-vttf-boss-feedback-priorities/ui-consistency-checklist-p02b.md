# UI consistency checklist - phase 02b

Written by hand from the code (no skill run), read 2026-12-06. Two regions of the admin draw flow are touched: the wizard params step and the group card unit warning. Counts are taken over the files named in each block. The code wins over this copy.

## 1. Draw wizard params step against its own siblings - from draw-params-step.tsx, 1 member of 1 candidate in apps/admin/src/pages/event-hub (the only params form of the wizard); form-field precedent counted over event-hub

Search: `<Switch`, `<Radio.Group`, `extra=` over apps/admin/src/pages/event-hub/*.tsx and apps/admin/src/resources/group-scoring-rules/*.tsx.

- [ ] holder - the existing `DrawParamsStep` antd `Form layout="vertical"`; the new fields render inside it after the numeric fields, GROUP only - the one form of the wizard, 1 of 1
- [ ] extra fields live in their own component `draw-group-rules-fields.tsx` rendered by the step, so draw-wizard.tsx (175 lines) only maps values - file size cap 200 lines (draw-wizard.tsx 175 before this phase, draw-types.ts 174 before and 195 after), level 1 (phase file)
- [ ] seeding choice - `Form.Item` + `Radio.Group` with `options` (value, label), like "Số VĐV đi tiếp mỗi bảng" (`ADVANCE_PER_GROUP_OPTIONS`) - 5 `Radio.Group` in event-hub, the 2 form-field ones in this wizard family use `options`; one sentence in `extra` ending in a full stop - 12 of 15 `extra=` files in event-hub are sentences with a full stop
- [ ] unit switch - `Form.Item valuePropName="checked"` wrapping a bare `<Switch />` with an `extra` sentence, as hasThirdPlaceMatch and the 02d lot switch do - 3 `Form.Item`+`Switch` pairs with `extra` (sub-event-edit-modal.tsx, group-scoring-rule-form.tsx x2); label is a noun phrase ("Tách VĐV cùng đơn vị"), not a question
- [ ] values - `DrawParamValues` gains `groupSeedingMode` and `separateByUnit`; `toPreviewBody` sends them for GROUP only, like `bestPlacedCount` (GROUP-only key list) - 1 precedent in the file, copied
- [ ] defaults - never hardcoded in the UI: starting values come from the preview response `params` (the file comment "Starting values come from the preview response"); a redraw seeds them from the draft (`DrawPreviewInitial`) - 1 of 1
- [ ] outlook warning - antd `Alert type="warning" showIcon message=...` with no action, as the wizard's own `resetFromDraft` and `thirdPlaceHint` alerts - 2 of 2 warning alerts in draw-wizard.tsx; the holder is the params step (a sibling of the two wizard alerts, which sit in the wizard body), one Alert per message, keyed by unit code; shown only while the switch is on and the preview has not failed (`!previewError`, as thirdPlaceHint)
- [ ] generate warning - the wizard keeps the generate response and calls `showWarnings(message, warningsOf(response))` after the success toast, labels in `WARNING_LABELS` (`UNIT_SEPARATION_RELAXED`, `UNIT_SEPARATION_INCOMPLETE`) - the shared write-warnings helper, 19 event-hub call sites use it; option list `GROUP_SEEDING_OPTIONS` lives in draw-labels.ts like the other option lists
- [ ] strings - Vietnamese literals in the component, copy from the phase file ("Rắn (ITTF)", "Tách VĐV cùng đơn vị") except these lead decisions that depart from or add to it: "cùng bậc" (not "cùng nhóm"), "(mặc định)" (not "(hiện tại)"), "(Đoàn/CLB)", "tab Danh sách đăng ký", and the new `UNIT_SEPARATION_INCOMPLETE` label; this wizard has no dictionary (0 of 40 literals use one) - 4 of 4 files in event-hub write literals
- [ ] preview refresh - changing a field calls the existing `onChange -> schedule` debounce (400 ms), no new fetch path - 1 of 1
- [ ] not copied from sub-event-edit-modal: its `disabled` locking (`mainDrawExists`), nothing here locks because a redraw replaces the draft; not copied from the group rule forms: `rulesLocked` (no such concept for a draw)

## 2. Group card unit warning against the same-club warning - from group-member-list.tsx / same-club-groups.ts, 3 members (group-tables-view.tsx, group-card.tsx, draw-panel.tsx all read `findSameClubGroups`)

Search: `findSameClubGroups`, `sameClubSummary`, `flaggedIds`, `Trùng CLB` over apps/admin/src/pages/event-hub.

- [ ] data - `findSameClubGroups` stays the only detector (3 of 3 consumers); an entry that has `unit` is compared by unit id, an entry without one by club as today, so a draw with no units reads exactly as before
- [ ] tags - "Trùng CLB" appears in 2 places: the member row in group-member-list.tsx (`Tag color="warning" bordered={false}`) and the card title in group-card.tsx (`Tag color="warning"`); both take their text from `conflictTagLabel` ("Trùng đơn vị" for unit conflicts, "Trùng đơn vị / CLB" when a card holds both) - 2 of 2 places, same props
- [ ] summary - `sameClubSummary` sentence "Bảng X có N VĐV cùng CLB (name)" gets the sibling "cùng đơn vị (name)" - the draw panel alert uses it unchanged (1 of 1 consumer)
- [ ] second line of the member - shows clubs as today; the unit name is not added (the card stays at two lines) - 1 of 1
- [ ] types - `EntryBrief.unit?: { id; code; name } | null` optional in draw-types.ts, like `byLot?` and `bestPlacedCount?` (cached payloads may lack it)
- [ ] redraw hint - the existing Alert "Bốc thăm lại" action in draw-panel.tsx opens the wizard with `initial` carrying the draft's flags; nothing new is added to the alert
- [ ] not copied from the best-placed card: its Tooltip/lot mark; a unit conflict is a warning tag like the club one, not an info mark
