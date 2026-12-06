# UI consistency checklist - phase 02c

Read 2026-12-06 from the code with the finding-patterns skill (sized as several regions of existing pages in one flow, no new page). Three regions of the admin draw wizard are touched: the params step (seed-count presets, knockout switches), the seeds step (pin column) and the generate warnings. Reference = the wizard's own steps (draw-params-step.tsx, draw-seeds-step.tsx, draw-group-rules-fields.tsx from 02b, entry-seed-cell.tsx); counts over apps/admin/src/pages/event-hub. The code wins over this copy.

## 1. Params step against its own siblings - from draw-params-step.tsx + draw-group-rules-fields.tsx, 1 form of 1 in the wizard

Search: `<Switch`, `valuePropName="checked"`, `extra=` over event-hub/*.tsx (02b counts kept, not recounted); `size="small"` buttons over event-hub.

- [ ] holder - the existing `DrawParamsStep` antd `Form layout="vertical"`; the new MAIN fields render after the numeric fields like the GROUP block - 1 of 1
- [ ] knockout switches - own component `draw-knockout-rules-fields.tsx` mirroring `draw-group-rules-fields.tsx` (02b precedent): `Form.Item name valuePropName="checked" label extra` wrapping a bare `<Switch />`; labels are noun phrases ("Tách VĐV cùng đơn vị", "Chia đều BYE cho hai nửa nhánh"), each `extra` one sentence ending in a full stop - the shared shape, 1 of 1 rules-fields component + 3 Form.Item+Switch pairs counted in 02b
- [ ] BYE switch only for plain MAIN (`groupFed` prop false); group-fed MAIN shows the unit switch only, and the wizard's one-line text becomes "Nhánh chính lấy người đi tiếp từ vòng bảng. Chọn có tách đơn vị hay không rồi bốc thăm." - as asked (phase file)
- [ ] seed-count presets - `draw-seed-count-presets.tsx`, antd `Button size="small"` x4 ("2" "4" "8" "16") in a `Flex gap="small"` under the seed input, inside one `Form.Item label="Số hạt giống"` with the input as `Form.Item name noStyle` (antd's compound-field pattern); `aria-label` "Đặt {n} hạt giống"; disabled when n > max(1, size/2) or n > entry count; a click sets the field and goes through the same `onChange -> schedule` debounce - small action buttons in event-hub are `Button size="small"` (majority of the `size="small"` hits; no `Space.Compact` and no button-group `Segmented` for actions in event-hub - Segmented is used only for pickers, 2 files)
- [ ] values - `DrawParamValues` gains `balanceByesByHalf`; `toPreviewBody` sends `separateByUnit` and `balanceByesByHalf` for MAIN only when the field is in the form, as 02b does for GROUP keys; defaults never hardcoded (from preview `params`) - 1 precedent, copied

## 2. Seeds step pin column against the seed cell - from draw-seeds-step.tsx / entry-seed-cell.tsx, 1 table of 1

Search: `Table.Column`, `InputNumber`, `size="small"`, `aria-label=` in draw-seeds-step.tsx and entry-seed-cell.tsx.

- [ ] column - a third `Table.Column` "Ghim" after "Hạt giống", fixed `width` like it; hidden (not rendered) for QUALIFYING and for GROUP without SNAKE - the table's own columns, 1 of 1
- [ ] cell - `draw-seed-pin-cell.tsx`: MAIN an `InputNumber size="small" min={1} max={size} precision={0} controls={false}` with placeholder "Tự động", GROUP+SNAKE an antd `Select size="small" allowClear` of group codes with placeholder "Tự động"; `aria-label` "Ghim của {tên VĐV}"; rendered only for rows that are seeds (MAIN: seed <= seed count) - mechanism copied from `EntrySeedCell` (size small, no controls, aria-label with the name, named width constant)
- [ ] state - local to the wizard in `use-draw-pins.ts` (not saved per cell like seeds: pins are draw request data); prefilled from the draft's `pins` via `draw-panel.tsx` `initial`, cleared for a row whose seed is removed - as asked (phase file)
- [ ] hint - one more `Typography.Text type="secondary"` line "Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống." beside the existing seeds hint, shown only while the column is - the step's own hint text, 1 of 1
- [ ] pins sent - only when pinnable (plain MAIN, or GROUP with SNAKE) and non-empty, so a body without pins stays byte-identical to today's (02b browser spec deepEquals the commit body) - as asked

## 3. Errors and warnings - the shared write-warnings helper

- [ ] generate warnings - `WARNING_LABELS` gains `PIN_OFF_PATTERN` "Có hạt giống được ghim ngoài vị trí theo luật." and `PIN_OUTSIDE_TIER` "Có hạt giống được ghim vào bảng ngoài nhóm hạt giống của mình."; the wizard already calls `showWarnings(message, warningsOf(response))` - the shared piece, 19 event-hub call sites (02b count)
- [ ] 422 INVALID_PIN - shown in the wizard's existing error `Alert type="error"` (its `failure.message`), with the per-pin field messages appended; no new message box - the wizard's own error holder, 1 of 1
- [ ] file size - draw-wizard.tsx (168 lines) stays < 200: body building / pins wiring go to `use-draw-wizard-body.ts` if needed - phase file
- [ ] not copied from entry-seed-cell: its save-on-blur PATCH and Tab focus chain (pins are not saved per cell); not copied from sub-event-edit-modal: its `disabled` locking

Values: no new colour/spacing literal; sizes come from antd `size="small"` and `gap="small"` as the members write them, widths through a named constant like `SEED_INPUT_WIDTH`. The `ui-consistency:values` skill was not invoked (no theme value is set by this work).

Cost: 13 project files opened, 5 searches, skill files read: SKILL.md, words.md, checklist.md.
