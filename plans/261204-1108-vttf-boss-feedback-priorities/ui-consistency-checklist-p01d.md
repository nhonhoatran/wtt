# UI-consistency checklist — P01d: group size cap 20 in the draw wizard "Thông số" step

Read 2026-12-04 at branch base `3ef3f2b`. Surface: `apps/admin/src/pages/event-hub/draw-params-step.tsx` (+ `draw-wizard.tsx`, `draw-labels.ts`). If this file and the code disagree, the code wins.

## How the step writes number fields (reference: the step itself, level 7)
- All four plain number fields (`seedCount`, `qualifierCount`, `groupSize`, `groupCount`) come from one `NUMBER_FIELDS` map: `label`, optional `extra`, `min`. Rendered as `Form.Item label extra` + `<InputNumber<number> min precision={0} />`. No `max` before this phase on these four; `bestPlacedCount` already sets `max={groupCount - 1}` (so `max` on an InputNumber here is an existing pattern).
- Hints sit in `extra` (below the input), a full Vietnamese sentence ending with a full stop. No tooltip, no placeholder hint.
- Bounds are not repeated in the label; `groupSize` min 3 comes from `MIN_GROUP_SIZE`, the admin mirror in `draw-labels.ts` ("Mirrors … in @kamito/competition-engine" comment).
- Server refusals are not placed next to the field: `draw-wizard.tsx` shows `error ?? previewError` in one `Alert type="error" showIcon` above the steps (line ~128). The Vietnamese text comes from the API (`GROUP_TOO_LARGE`, ADVANCE_TOO_LARGE, ...).

## Checks for the implementation
- [ ] `groupSize` InputNumber has `max=20` (spinner and typing clamp at 20); `groupCount` is not given a max (engine/API own it, up to 26 groups).
- [ ] `extra` text on `groupSize` states the range as a sentence: "Từ 3 đến 20 VĐV. Số bảng sẽ tính theo số này." Same style as the neighbours (sentence + full stop, no bracketed numbers).
- [ ] Bounds come from the mirrored constants (`MIN_GROUP_SIZE`, `MAX_GROUP_SIZE`), not literals in the JSX; mirror test pins both to the engine values.
- [ ] Editing `groupCount` to a value that makes a group > 20 (e.g. 45 entries, 2 groups): the preview request fails and the red Alert above the steps shows the Vietnamese text "Mỗi bảng tối đa 20 VĐV. Tăng số bảng hoặc giảm số VĐV mỗi bảng." No raw English engine message, no field-level error expected.
- [ ] Typing 21 in `groupSize` is clamped to 20 by the input (the DTO message "Tối đa 20 VĐV mỗi bảng" is the fallback for direct API use).
- [ ] After a refusal the wizard stays usable: changing the count back clears the Alert and the preview returns.
- [ ] Layout unchanged on desktop and mobile (the longer `extra` wraps; nothing overflows; field order unchanged).
- [ ] Settings page: "Số VĐV mỗi bảng (mặc định)" accepts up to 20 (min 3, default 4 unchanged); 21 is refused by the existing number-setting validation.
