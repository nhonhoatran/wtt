# Phase 27d — Admin UI: format fields, third-place switch, best-placed card, labels (Group T)

**Status: completed** (6c76b62) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-27d-admin-format-settings-best-placed-card-and-third-place.md`
Blocked by: P27c (R), P28b, P29b (S). Parallel with: P27e (client only). Sole owner of `apps/admin/**` in T.

## Related Code Files
- **Create:** `apps/admin/src/pages/event-hub/best-placed-card.tsx` (Q7), `apps/admin/src/pages/event-hub/group-standings-columns.tsx` (Q7 extraction), `apps/admin/test/browser/knockout-formats.browser.mjs` (+ `.fixture.tsx`, `.html` if the harness pattern needs them)
- **Modify:** `apps/admin/src/pages/event-hub/{draw-labels.ts, draw-params-step.tsx, use-draw-preview.ts, draw-wizard.tsx, draw-summary-text.ts, draw-types.ts, group-tables-view.tsx, group-card.tsx, sub-event-edit-modal.tsx, sub-event-columns.tsx, sub-event-labels.ts}`; conditional (P1 yes) `apps/admin/src/pages/results/{match-action-bar.tsx, match-drawer-body.tsx}`; conditional (Q2 = B) `apps/admin/src/pages/ranking/ranking-stage-labels.ts`; `apps/admin/test/{draw-labels.test.mjs, sub-event-labels.test.mjs}`
- **Delete:** none
- **Must not touch:** `apps/api/**`, `packages/**`, `apps/client/**` (P27e), `docs/**`.

## Context Links
- **UI checklist W5** `ui-consistency-checklist-w5.md`: §(A) wizard + setting, §(B) switch, §(C) group cards + best card, §(D) bracket/labels/score entry, Q1–Q3, P1, copy rows A–D. Every UI line below cites it; the checklist's own Q1 is user Q7, its Q2/Q3/P1 are user Q8 (plus Q1/Q3/Q5 for the switch home, best-placed scope and ties).
- Code: wizard `draw-params-step.tsx:10-15,22-27,49-55`; `use-draw-preview.ts:9,15-23`; `draw-wizard.tsx:48-54,67,115,120,125`; summaries `draw-summary-text.ts:8,24`; advance options `draw-labels.ts:11-18`; standings table `group-card.tsx:73-100`; grid `group-tables-view.tsx:84-105`; modal switch `sub-event-edit-modal.tsx:44,106-108` (receives `draws: DrawRef[]`); list `sub-event-columns.tsx:62-68`; drawer copy `match-action-bar.tsx:38`, `match-drawer-body.tsx:98` (181 lines).
- API contracts (copied): preview/generate `params` += `bestPlacedCount: number | null`, `thirdPlaceMatch: boolean`; `defaults.bestPlacedCount = 0`; `DrawSummary.bestPlacedCount`; refusals arrive as Vietnamese `message` (ADVANCE_TOO_LARGE, BEST_PLACED_TOO_MANY, THIRD_PLACE_TOO_SMALL, Q3 B: BEST_PLACED_NEEDS_TWO); sub-event `hasThirdPlaceMatch` (409 `SUB_EVENT_HAS_DRAFT_DRAW`/`SUB_EVENT_RULES_LOCKED` with `fields.hasThirdPlaceMatch` once a MAIN draw exists); `GET /admin/draws/:id/groups` += `bestPlaced: { place, slots, final, rows: [{ rank, group, entryId, played, won, lost, matchPoints, gamesFor, gamesAgainst, pointsFor, pointsAgainst, qualified, byLot }] } | null`; placement refusal 409 `BEST_PLACED_NOT_FINAL` (Vietnamese); bracket rounds include code `3P` (number after the final); labels for `3P`, LOSER_OF, BEST_PLACED already exist (P27a).

## Overview
Priority P2. Effort M (~2 d). BTC chooses 1–4 per group and the number of best-placed qualifiers in the group wizard, turns on "Có trận tranh hạng Ba" per sub-event, sees the best-placed table under the group cards, and the 3P match appears as its own column after the final.

## Key Insights
- Every surface is a family of one (checklist header): follow each page's own way (level 3).
- The 3P column needs no layout code: its round number follows the final (`bracket-layout.ts:50-53` sorts by number), `roundTitle` already reads "Tranh hạng Ba", `RoundFormatSelect` gives it its own match format (§D).
- `qualified` comes from the API for best-placed rows too, so `group-card`'s "Đi tiếp" tag needs no change (§C).

## Requirements
- §(A) wizard: `ADVANCE_PER_GROUP_OPTIONS` + `{3: 'Nhất đến hạng 3 (3)'}`, `{4: 'Nhất đến hạng 4 (4)'}` (update the comment at :11); best-placed `NUMBER_FIELDS` entry right after the radio, label "Số suất {Nhì bảng | hạng n} tốt nhất" (place = advance + 1; Q3 B: only "Số suất hạng 3 tốt nhất", shown only while advance = 2), extra "VĐV/cặp đứng thứ {n} có thành tích tốt nhất giữa các bảng được đi tiếp thêm. Để 0 nếu không dùng.", `InputNumber min={0} max={groupCount − 1} precision={0}` (its own `min`, not the ternary at :55), start value from `defaults.bestPlacedCount`; thread through `DrawParamValues`, `toPreviewBody`, `formValuesOf`; refusals show in the existing top `Alert type="error"` with "Tiếp tục"/"Bốc thăm" disabled (`blocked`).
- Summaries: GROUP "… · {n} đi tiếp mỗi bảng · {k} {hạng n} tốt nhất" (only when k > 0); MAIN "· có tranh hạng Ba" when `params.thirdPlaceMatch`. Group-knockout MAIN keeps "Nhánh chính lấy người đi tiếp từ vòng bảng nên không cần thông số." (Q1 A/B; **Q1 = C**: a `Switch` "Có trận tranh hạng Ba" in `DrawParamsStep` for MAIN, rewrite that line, keep the seeds-step skip keyed on `paramFieldsFor(...).length === 0`).
- §(B) switch (Q1 A): `Form.Item name="hasThirdPlaceMatch" label="Có trận tranh hạng Ba" valuePropName="checked"` with `<Switch disabled={drawsLoading || mainDrawExists} />` right after "Có vòng loại", extra "Khóa khi nội dung đã có nhánh chính."; `resetFields` includes it when it becomes locked; list `<Secondary>Có tranh hạng Ba</Secondary>` after "Có vòng loại"; `SubEventRecord.hasThirdPlaceMatch`. **Q1 = B**: disabled with the other rule fields (`readOnly`), no extra line.
- §(C) best-placed card (Q7 yes → `best-placed-card.tsx` + `group-standings-columns.tsx` shared with `group-card`): under the grid, full width, gap `token.margin`; `Card size="small"` title "{Nhì bảng | Hạng n} tốt nhất", extra secondary "{k} suất đi tiếp"; `Table size="small" pagination={false} scroll={{ x: 'max-content' }}` columns Hạng (56) · VĐV + "Đi tiếp" tag · Bảng · Trận · Thắng-Thua · Ván · Điểm (numbers right); not final → no tags + `Typography.Text type="secondary"` "Chốt khi mọi bảng đấu xong."; `byLot` rows → secondary note "Bằng chỉ số, xếp bằng bốc thăm." under the table (Q5 A); note line for groups of different sizes "Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận." (Q4 A); `Empty` when no rows; published GROUP draws with `bestPlaced` only. **Q5 = B**: warning Alert + "Phá hòa" opening a modal written like `ManualTiebreakModal`, PATCH `/admin/draws/:id/best-placed-ranks`.
- §(D): no edits to lists/filters/sheets (labels from P27a); placement refusal goes through `report` → `message.error` (draw-action-bar unchanged).
- P1 (Q8 A): drawer sentences say the winner moves on only for matches with a next match; final, 3P and group matches read "Kết quả sẽ hiện trên trang giải." (`match-drawer-body.tsx` stays < 200: move the sentence helper into `match-action-bar.tsx` or a labels file).
- **Q2 = B**: `stageLabel` adds `3RD` "Hạng Ba (thắng tranh hạng Ba)", `4TH` "Hạng Tư (thua tranh hạng Ba)".
Non-functional: antd + `theme.useToken()` values only, no literals; files < 200 lines (`draw-types.ts` 163 → ≤ 185).

## Architecture
Wizard form → `useDrawPreview` body (`bestPlacedCount`) → preview/generate. Sub-events tab → modal (`draws` from the overview decide the lock). Groups view → `GET …/groups` → `GroupCard`s + `BestPlacedCard`. Bracket view → `buildBracketLayout` → 3P column.

## Implementation Steps
1. Types + labels + options + summary texts; unit tests.
2. Wizard field + threading; switch + list.
3. Columns extraction; best-placed card; group-tables-view wiring.
4. P1 copy (if approved); Q-branches.
5. Browser test (routes mocked, as `registration-questions.browser.mjs`); `ui-consistency:verifying` at 390 / 1440 against the checklist.

## Tests (F = must fail on HEAD)
- Unit `draw-labels.test.mjs`: **F** four advance options; best-placed label per place; summary strings with k and "có tranh hạng Ba". `sub-event-labels.test.mjs`: **F** list line.
- Browser `knockout-formats.browser.mjs`: **F** advance 3 selectable, best field appears/hides, preview body carries `bestPlacedCount`, the API refusal shows in the top Alert and blocks "Tiếp tục"; **F** switch editable with only a GROUP draw, disabled with a MAIN draw, PATCH carries `hasThirdPlaceMatch`; **F** best card: provisional note, then "Đi tiếp" tags and lot note; **F** bracket shows a "Tranh hạng Ba" column after "Chung kết" with "Thua #n" placeholders.
- Regression: admin unit suite, `score-drawer-hardening`, `table-board`, `auto-schedule`, `results-refresh` browser specs; admin full-flow (gate).

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/knockout-formats.browser.mjs apps/admin/test/browser/score-drawer-hardening.browser.mjs apps/admin/test/browser/table-board.browser.mjs apps/admin/test/browser/auto-schedule.browser.mjs
```
Browser specs mock routes (no DB). If a spec needs the real API, print the DB target and refuse non-`_test` first; never alongside P27e's Playwright run.

## Todo List
- [ ] F tests red on HEAD · [x] wizard + summaries · [x] switch + list · [x] best card + extraction · [x] P1 / branches · [ ] browser + ui verifying

## Success Criteria
- BTC can set up "nhất đến hạng 3/4", "N hạng 3 tốt nhất" and "Có trận tranh hạng Ba" without help text outside the screens, sees why a shape is refused, and follows the best-placed table to the knockout.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Wizard field order/labels drift from the checklist | M×L | Exact strings above; ui verifying pass |
| Switch lock differs from API lock | L×M | Same rule (MAIN exists); 409 fields mapped to the field anyway |

## Security Considerations
- No new permission; buttons follow existing `canUpdate`.

## Next Steps
- W5 gate (lead). Docs after T: `draws-and-groups.md` screenshots/steps, `project-changelog.md`, roadmap gap row.

## Unresolved questions
- Q1, Q3, Q5, Q7, Q8 (and Q2 B) branches above.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
