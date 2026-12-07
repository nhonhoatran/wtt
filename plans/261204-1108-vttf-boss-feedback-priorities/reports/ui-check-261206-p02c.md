# UI check - phase 02c (V2 admin draw wizard)

Checker: a separate agent, not the author. Calibration was run by the dispatcher earlier for this checker kind; none here.
Checked against `ui-consistency-checklist-p02c.md`, branch v2/02c (diff 3ea1134..HEAD, apps/admin). Read from code only; nothing rendered.
Earlier checker reports of this kind: none in `reports/` (no `ui-check*` file; the p02b checklist carries no section results).

Pages / files: draw-params-step.tsx, draw-knockout-rules-fields.tsx, draw-seed-count-presets.tsx, draw-seeds-step.tsx, draw-seed-pin-cell.tsx, draw-wizard.tsx, use-draw-wizard-body.ts (new, not in the handed list but in the diff), use-draw-pins.ts, use-draw-preview.ts, draw-panel.tsx, draw-types.ts, api/write-warnings.ts. Not of the kind (no UI of their own): use-draw-pins.ts, use-draw-wizard-body.ts, use-draw-preview.ts, draw-types.ts; checked only for what the user reads or sees happen.

Checklist lines with no difference found: 1.holder, 1.knockout switches, 1.BYE switch only plain MAIN + group-fed text, 1.seed-count presets, 1.values; 2.column, 2.cell, 2.hint, 2.pins sent; 3.generate warnings (holder), 3.422 holder, 3.file size (draw-wizard.tsx 180 lines), 3.not copied.

## Differences

```
draw-seeds-step.tsx against the seeds step / entry-seed-cell
  Ghim cell, keyboard   unreachable by Tab. EntrySeedCell's Tab chain (moveFocus, draw-seeds-step.tsx:56-62;
                        onKeyDown preventDefault, entry-seed-cell.tsx:49-51) jumps from a row's seed cell to the
                        next row's seed cell, so it skips the new column that sits between them. The chain only
                        lets Tab through at the last row, which is normally unseeded (sorted seed asc) and has no
                        pin cell. Seeded rows' pin cells can be reached by mouse only. Before 02c every focusable
                        cell of this table was in the chain (1 editable column of 1).
                        Fix options: send Tab from a seed cell to the same row's pin cell when it has one, or stop
                        overriding Tab while the pin column is shown.

draw-wizard.tsx + use-draw-wizard-body.ts against the wizard's params step
  failure the step      a params change that makes a pin invalid has no way out on that step. Lowering
  cannot fix            "Số hạt giống" below a pinned seed (one click with the new 2/4/8/16 presets; also a MAIN
                        draft redraw, whose pins come prefilled) or lowering "Số bảng" below a pinned group (GROUP
                        SNAKE) makes the preview answer 422 INVALID_PIN (draw-params.service.ts:125 validates pins
                        on preview). The error Alert shows and "Tiếp tục" is disabled (blocked includes previewError,
                        draw-wizard.tsx:126,173), but the pin can only be cleared in the seeds step, which cannot be
                        reached. The user has to guess and restore the old value. Every other preview error on the
                        params step is fixed by a field on the same step. onParamsChange (use-draw-wizard-body.ts:27-30)
                        sends the pins unchanged. Related: the clearing effect in the seeds step
                        (draw-seeds-step.tsx:52-54) covers the rows of the current table page only.
                        Fix options: drop pins that no longer fit (seed > seedCount, group beyond groupCount) when
                        the params change, or keep "Tiếp tục" enabled when the only error is INVALID_PIN.

use-draw-pins.ts drawErrorText against the project's field errors
  "Ghim thứ N: …"       names a pin by its index in the request body, which the page never shows. The order is the
                        order the pins were set (setPin re-pushes a changed pin at the end, use-draw-pins.ts:14-15).
                        For example, "Có hạt giống được ghim không hợp lệ. Ghim thứ 2: Chỉ ghim được hạt giống."
                        does not tell the user which row. The project names the player where a seed is refused:
                        EntrySeedCell puts the API message under its own input with a red outline, and the pin
                        cell's own aria-label is "Ghim của {tên VĐV}". The holder (the wizard Alert) is as
                        agreed; the words are not in the phase file.
                        Fix: name the VĐV ("Ghim của {tên}: …") from the entry id of pins[i], or mark the cell.

write-warnings.ts UNIT_SEPARATION_RELAXED, now also raised for MAIN (draw-generation.service.ts:78)
  words do not fit      "Có bảng còn VĐV cùng đơn vị vì đơn vị có nhiều VĐV hơn số bảng" (some groups still
  knockout              have same-unit players because a unit has more players than groups). For a MAIN draw
                        both the subject and the reason are wrong. A knockout has no "bảng". The API raises the
                        code whenever any first-round same-unit pair remains (unitFirstRoundPairs > 0), avoidable
                        or not (seeds, pins and BYEs are fixed), so "vì đơn vị có nhiều VĐV hơn số bảng" is not the
                        cause either. The words fit GROUP only. The project already has a string for a first-round
                        bracket meeting: FIRST_ROUND_REMATCH "Có VĐV cùng bảng gặp lại nhau ngay ở vòng đầu nhánh
                        chính, …". Labels are keyed by code alone (warningLabel), so the admin cannot
                        word it per kind without either a new API code for MAIN (e.g. one whose label reads "Có VĐV
                        cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính") or the wizard mapping the code by kind.
                        Owner/lead decision on the wording; the code change is small either way.
```

## Against the request (not deviations, reported and left)

- New labels `PIN_OFF_PATTERN` / `PIN_OUTSIDE_TIER` end with a full stop. None of the other 11 `WARNING_LABELS` entries do, and the toasts sit beside them. The phase file quotes them with the stop. Lead decides whether the stop belongs to the label or only to the quoted sentence in the spec.
- Knockout "Tách VĐV cùng đơn vị" `extra` "Hạt giống và luật nhất–nhì cùng bảng được ưu tiên trước, rồi mới tách đơn vị." is shown on plain MAIN too, where there are no groups and no first–second rule. The words fit group-fed MAIN only. The wording is the phase file's.
- MAIN pin cell takes a bracket position number (placeholder "Tự động", max = size, clamped silently), but nothing in the admin shows position numbers. admin-bracket-view / bracket-layout only sort by `position` and never print it. The hint does not say "vị trí 1–{size}". As asked; a wording change to the hint would help.

## Observations (outside the checklist)

- The preview now returns `warnings` (PIN_OFF_PATTERN / PIN_OUTSIDE_TIER), but the wizard shows them only as toasts after "Bốc thăm". The user does not see them while pinning. The checklist only asks for the generate warnings.
- GROUP shows `DrawUnitOutlookAlert` under the unit switch. The MAIN unit switch has no counterpart, because the API sends no outlook for MAIN. Same switch name, different feedback. Not asked.

## True, but not this task's

- `draw-types.ts` is 203 lines (types only; the developer noted it).
- `UNIT_SEPARATION_RELAXED`'s reason clause is already wrong for some GROUP cases (02b review H2 / R3 leftover). The MAIN case above adds to it.

## Not evaluated (only rendering shows these)

- Whether the 120 px "Ghim" column fits the Select (96 px, "Bảng A" plus the clear icon) and the InputNumber placeholder "Tự động" without clipping. Whether the 640 px modal table gains a horizontal scroll with the extra column.
- Whether the preset row wraps, and the spacing under the seed input as rendered.
- Where the Select dropdown opens inside the modal and the table's scroll area, and whether it gets clipped.
- Focus visibility on the new buttons, Switch and cells (antd defaults; not rendered).
- That antd `Select` forwards `aria-label` to its combobox input. I did not read this in the library source, so it is assumed, not verified.
- Contrast: no new colour pairs (only the existing `Typography.Text type="secondary"` pair), so none were evaluated. No class names and no stylesheets in the new files; antd CSS-in-JS only.
- The browser spec `draw-pins-and-presets.browser.mjs` has not been run (the developer report says it is pending).

## The whole set

Compared together: 12 files of the wizard flow. The params step's two rules-fields components agree in shape (`Form.Item name valuePropName label extra` with a bare `Switch`). The presets and pin cells follow the `size="small"` and named-width habits. Four files differ, as listed above: draw-seeds-step.tsx (keyboard), draw-wizard.tsx / use-draw-wizard-body.ts (step trap), use-draw-pins.ts (pin naming) and write-warnings.ts (RELAXED wording for MAIN). None are parked.

Cost: 12 files compared. 19 project files opened by this checker (3 plan/report files, 13 source files read, 3 seen through git diff). 15 searches (4 Glob, 11 Grep) and 2 git commands. No other checker ran on this kind for 02c. Skill files read: verifying SKILL.md only. These counts are kept, not estimated.

## Re-check (6226bc4)

Same checker, same checklist. Read from `git diff aec4c9a..6226bc4` (admin src + the two API draw files) and the files as they are at HEAD 6226bc4. Nothing was rendered.

### The four differences

1. **Keyboard reach: fixed.** The Tab chain is now seed cell → same row's pin cell → next row's seed cell (`moveFocus` builds the chain from `seedInputs` and `pinInputs`; the pin cell registers through `ref`).
   - From a pin cell, Tab and Shift+Tab are the browser's own. In DOM order these land on the next row's seed cell and the same row's seed cell, so the chain holds both ways.
   - Rows without a pin cell still go seed → seed.
2. **Trap on the params step: fixed, with one difference (below).**
   - A params change drops pins that no longer fit (`keepFittingPins`).
   - An INVALID_PIN preview away from the seeds step drops the refused pins and previews again (`useDrawWizardBody` safety net), so "Tiếp tục" no longer stays blocked.
   - A draft's stale pins are dropped on opening (`seedWithoutStalePins`).
3. **"Ghim của {tên}: …": fixed.** The name comes from the rows of the seeds step or from the draft's pinned entries. It matches the cell's own aria-label "Ghim của {tên}". "Ghim thứ N" stays only as a fallback when the entry is unknown, which does not happen on the normal path.
4. **RELAXED wording for MAIN: fixed.**
   - MAIN now raises `UNIT_SEPARATION_FIRST_ROUND` (`draw-generation.service.ts:79`), labelled "Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính".
   - It follows FIRST_ROUND_REMATCH's wording and, like the other 11 labels, has no full stop.
   - GROUP keeps RELAXED / INCOMPLETE, whose words fit groups.

### Wording items

- The pin labels have no trailing full stop, so all 14 `WARNING_LABELS` entries now agree.
- The MAIN pin hint ends "Vị trí từ 1 đến {size}." It is shown only for position mode with a known size, and gives the range the cell clamps to.
- The unit switch help is split. Plain MAIN reads "Hạt giống được ưu tiên trước, rồi mới tách đơn vị.", group-fed MAIN keeps the phase text. The words now fit each case.
- New API refusal "Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE." (`draw-planner.ts`) reuses the switch's name ("chia đều BYE") and says what to do. It is shown in the wizard's existing error Alert.
- The API preview no longer returns `warnings`, so the earlier observation that pin warnings appear only after "Bốc thăm" is moot. They are generate-only by design now.

### Differences found in this re-check

```
use-draw-wizard-body.ts onParamsChange against the wizard's own safety net / resetFromDraft
  silent pin drop       the most common way to lose a pin shows no notice. Lowering the seed count below a pinned
                        seed (one click on a preset) or the group count below a pinned group goes through
                        keepFittingPins → replacePins(kept) (lines 85-86) and never sets droppedRefused. The pin
                        is gone with nothing said until the user reaches the seeds step. The other two ways pins
                        are dropped without the user clearing them (stale draft pins: pinsDropped; refused on
                        preview: droppedRefused) show "Đã bỏ các ghim không còn hợp lệ". pinsNotice's own comment
                        says "Pins were dropped without the user clearing them … the wizard says so". One event,
                        two outcomes. Fix: set the notice when keepFittingPins drops any pin.

draw-wizard.tsx:151 the new notice against its sibling Alerts
  holder / component    as the family: Alert type="warning" showIcon in the params step, next to the
                        resetFromDraft and third-place hints. No difference.
  wording               "Đã bỏ các ghim không còn hợp lệ" has no full stop. The wizard's other literal Alerts all
                        end with one, 4 of 4 ("…mặc định.", "…Cần ít nhất N người.", "…thay nháp cũ.",
                        "…bốc thăm lại."). Across draw-*.tsx it is 5 of 6. Its neighbour resetFromDraft also says
                        what was changed and why. This one names neither the players nor the reason, e.g.
                        "Đã bỏ ghim của An, Bình vì không còn hợp lệ với thông số mới." The names are
                        available through pinEntries.entryOf.
```

### Observations (not differences)

- When a draft's pins are dropped on opening, `seedWithoutStalePins` also drops the draft's seed count, so the form returns to the default. The notice mentions only the pins. resetFromDraft, by contrast, says the sizing was recalculated. Worth one more clause if the lead wants it.
- Both notices stay up for the rest of the wizard session, even after the user pins again. resetFromDraft behaves the same way, so this is consistent with the family.

### Not evaluated (rendering)

- In the safety-net path, the refused preview's red error Alert ("Ghim của X: …") is likely visible for the debounce plus the retry, before it clears. Whether that reads as a flash or as a lasting error depends on timing; not rendered.
- The width items listed earlier still apply, and the pin hint is now longer ("…Vị trí từ 1 đến 64."); its wrapping is not rendered.
- Real focus movement from antd `Select` / `InputNumber` `ref.focus()` is assumed from the library API, not run. The browser spec was extended (59a0dc7) but I did not run it.

### The whole set (final, this kind)

There are 14 files in the wizard flow: the 12 from before plus `draw-pin-rules.ts` and `draw-preview-fallback.ts`, which hold logic only and are not of the kind. The last two are checked only for words and behaviour.

- 12 of 14 match the checklist and each other:
  - Rules-fields shape.
  - `size="small"` controls with named widths.
  - Hints as `Typography.Text type="secondary"`.
  - Errors in the wizard's single error Alert.
  - Warnings through `WARNING_LABELS` / `showWarnings`.
  - One name for one thing: "Ghim của {tên}" in both the aria-label and the error, "chia đều BYE" in both the switch and the refusal, and "Tự động" as the placeholder.
- 2 differ, both small:
  - `use-draw-wizard-body.ts`: the silent pin drop.
  - `draw-wizard.tsx`: the notice's wording (no full stop, no names or reason).
- None parked.

Cost (all checks of this kind, one total): 12 files compared first, 14 at re-check. Project files opened: 19 first, plus 13 seen through the re-check diff and 1 saved diff output, so 33 views of about 23 distinct files. 16 searches (4 Glob, 12 Grep) and 6 shell commands (git / line counts). No other checker ran on this kind. Skill file read: verifying SKILL.md only. These counts are kept, not estimated.

## Re-check 2 (1a319e8)

Same checker. Read from `git diff 6226bc4..1a319e8 -- apps/admin/src` (4 files). Nothing was rendered.

- **Silent pin drop: fixed.** `onParamsChange` now sets `dropped` whenever `keepFittingPins` drops a pin, so seed-count and group-count changes show the notice. The three drop paths (stale draft pins, a params change, a refused preview) now share one state and one text (`pinsDroppedText`).
- **Notice wording: fixed.**
  - With known names it reads "Đã bỏ ghim của {tên1, tên2} vì không còn hợp lệ với thông số mới.", otherwise "Đã bỏ các ghim không còn hợp lệ.".
  - Both end with a full stop, like the wizard's other 4 Alerts.
  - A redraw whose carried seed count was dropped appends " Số hạt giống trở về mặc định.".
  - Holder and component are unchanged (warning Alert in the params step).
- No new difference. The notice shows the latest drop only and stays up after re-pinning, the same as resetFromDraft.
- Still not evaluated (rendering): the items listed in the first check and in Re-check 1. The browser spec was not run by this checker.

**Final whole set of this kind:** 14 files (12 of the kind plus 2 logic-only helpers checked for words and behaviour). 14 of 14 match the checklist and each other. 0 differ, 0 parked.

Cost (all checks of this kind, one total): 14 files compared. About 37 file views of about 23 distinct files (19 first, 14 via the re-check 1 diff plus its saved output, 4 via the re-check 2 diff). 16 searches (4 Glob, 12 Grep) and 7 shell commands. No other checker ran on this kind. Skill file read: verifying SKILL.md only. These counts are kept, not estimated.
