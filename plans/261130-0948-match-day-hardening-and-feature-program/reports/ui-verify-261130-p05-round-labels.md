# UI verify — P05 round labels (Adj-2 + Q1)

Checker: separate agent (not the author). Read-only on `F:\wtt-wt\p05` (uncommitted diff). Checklist: `ui-consistency-checklist.md` lines 80-84 (Adj-2), 96 (Q1), 130 (new copy).
Bound: as the checklist names it — `apps/admin` + libs, `apps/client` + libs. Calibration (planted-difference proof) is the dispatcher's job; none was shown to this checker, so treat this result as unproven until it is.
Not rendered: every width/wrap/overflow statement below is from the code, not a screen.

## Line by line

| # | Line | Result | Where |
|---|------|--------|-------|
| 81 | admin QF-n no longer raw; Q1 wording | PASS | draw-labels.ts:59-60 — 'Vòng loại · Lượt quyết định' / `Vòng loại · Lượt ${number}`; with no number → 'Vòng loại' |
| 82a | client GRn: one key in `bracket.rounds`, vi + en, via `t.rounds` + `format()` | PASS | vi.json:44 "Lượt {n}", en.json:44 "Matchday {n}", render-bracket-labels.ts:14 |
| 82b | admin keeps literals inside `roundTitle` | PASS | draw-labels.ts:54-60 (map became an if-chain, still literals in the helper) |
| 82c | "unknown-code fallback is unchanged in both apps" | FAIL (narrow) | draw-labels.ts:53 and render-bracket-labels.ts:10 now fall back for every code `describeRoundCode` rejects (round-codes.ts:43-45: `R` only when n ≥ 16 and a power of two, no leading zeros). Before, any `R<digits>` got "Vòng n" / "Round of n". Engine-generated codes are unaffected (knockoutRoundCode never emits R2/R4/R8/R12). Reachable only through ranking stage codes, which accept custom `[A-Z][A-Z0-9]{0,9}` (api ranking-rule-dtos.ts:9): admin ranking-stage-labels.ts:18 → a custom "R12" now reads "R12 (R12)" instead of "Vòng 12 (R12)"; client ranking-stage-label.ts:11 → "R12" instead of "Round of 12". Fix (if such codes matter): in both helpers, before `return code`, keep the old `/^R(\d+)$/` → 'Vòng {n}' / `t.rounds.R` branch; or record in the checklist that the fallback deliberately widened. |
| 83 | both apps print the same number | PASS for match/bracket surfaces; see below | admin uses `round.number` at all 8 qualifying-capable sites; client uses `round.number` at its 8 match/bracket sites. Same DB field (derive-matches.ts:66-68, ascending per section). |
| 84 | writes = two helpers + one key per client dictionary | PASS, wider than stated | Also: `@kamito/competition-engine` added to apps/client/package.json; `roundNumber`/`round.number` added to 3 API views + 3 admin types. Additive, flagged only. |
| Q1 | group matchday "Lượt {n}" in both apps | PASS | draw-labels.ts:58; vi.json:44 |
| Q1 | client qualifying strings unchanged | PASS | vi.json:42-43, en.json:42-43 untouched |

Call-site reach: 9 admin files changed pass the number; the 2 unchanged admin sites are correct without it (group-schedule.tsx:18 is GR only; ranking-stage-labels.ts handles QF-n itself before :18). All 10 client call-site files unchanged and already pass `number`.

## Differences found beyond the lines

1. **Duplicated stage name in the round filter — FAIL.** use-round-options.ts:36, when the sub-event has >1 published draw: `${roundTitle(...)} · ${DRAW_KIND_LABELS[kind]}` → "Vòng loại · Lượt 1 · Vòng loại", "Vòng loại · Lượt quyết định · Vòng loại". Shown in the unscheduled panel's round Select (unscheduled-panel.tsx:76). Fix: skip the suffix when the title already carries the stage, e.g. `const title = roundTitle(round.code, round.number); const label = labelled && round.kind !== 'QUALIFYING' ? \`${title} · ${DRAW_KIND_LABELS[round.kind]}\` : title;`.
2. **Prefix shown where the draw is already on screen — needs a decision.** Q1's own reason for "Vòng loại ·" is "shown without its draw (lists, drawer header, sheets)". The bracket view shows it under its draw: section heading 'Vòng loại' (admin-bracket-view.tsx:87, draw-labels.ts:41) then each column header "Vòng loại · Lượt 1" / "Vòng loại · Lượt quyết định" (admin-bracket-view.tsx:95), and the select's aria-label repeats it (round-format-select.tsx:52). Option: `roundTitle(code, number, { inDraw: true })` returning 'Lượt quyết định' / `Lượt ${number}` at those two sites. Not changed without the user, since Q1's approved strings name no per-site split.
3. **Filter grouping changed.** use-round-options.ts:33-39 merges rounds by label. Before, one option per code (all sections' "QF-2"); now by section-local number, so "Vòng loại · Lượt 1" merges each section's first round (different codes when sections differ in size). Arguably better; flag only.

## Longer labels in narrow places (code-read; render to confirm)

- Session grid cell (session-grid-cell.tsx:35-38): secondary SM text, no ellipsis, `overflowWrap: 'anywhere'`, min column 104px (session-grid.tsx:9). "#123 · MS-U15 · Vòng loại · Lượt quyết định" will wrap to 2-3 lines; cell has `minHeight` only, so it grows, no clipping. Row height grows for that row.
- Unscheduled panel item (unscheduled-panel.tsx:46-49): same, wraps, no clipping.
- Bracket column header (admin-bracket-view.tsx:95): 220px, strong 14px; "Vòng loại · Lượt quyết định" is near the width — may wrap, making that column's header taller than its neighbours and nudging its match cells (columns use `justify="space-around"`).
- Match sheet h2 (match-sheets-print-page.tsx:57-60; css: 14pt, sheet has fixed height + `overflow: hidden`): ~48 chars fits one line on A4 with short sub-event codes; a long code wraps and pushes the bottom (signature rows) toward the clipped edge. Print preview needed.
- Drawer header Tag (match-drawer-header.tsx:13): Tag doesn't wrap its text, but the parent Flex has `wrap`, so it drops to its own line. OK.
- Results "Vòng" column (results-match-columns.tsx:59): no width, wraps. Mobile line (:50) wraps. OK.
- Dashboard pending (pending-matches-table.tsx:61): plain Text, wraps. OK.

## True, but not this task's

- Client ranking stage labels number qualifying by `fromFinal` (client ranking-stage-label.ts:11: QF-3 → "Lượt 3"), while bracket/match pages number by `round.number` (QF-3 in a 3-round section → "Lượt 1"). So the same round gets two numbers in the client. Admin ranking has its own wording (ranking-stage-labels.ts:13-16). Was already like this; relevant to line 83's intent.
- "Lượt" now has three meanings on the schedule page: the grid's slot-order column header 'Lượt' (session-grid.tsx:61), group matchday "Lượt n", qualifying "Vòng loại · Lượt n". The first two were there before; Q1 approved the third.
- Schedule export writes the raw `m.round.code` (api exports/schedule-export.service.ts:60). This is an export file, not a page, so it isn't checked here.

## Not evaluated (needs a browser)

- Real widths: bracket header wrap at 220px, grid-cell line count at 104px, print h2 wrap and sheet clipping in print preview (A4, 2 sheets per page).
- antd Select option/selected-value truncation for the longer round filter labels.
- Screen-reader output of the new aria-label (round-format-select.tsx:52).
- Client rendering of "Matchday {n}" / "Lượt {n}" in bracket chips (bracket-round-chips.tsx:34). GR codes probably never reach the client bracket components, and match-card / results-strip show "Bảng X" when `groupCode` is set.

## Cost (estimate, not kept exactly)

1 checker, no sub-agents. About 30 files opened (16 diffed files, round-codes.ts, derive-matches.ts, 3 API views, ranking-stage-labels x2, group-schedule, session-grid(-cell), unscheduled-panel, admin-bracket-view, match-drawer-header, print css, 2 tests, get-dictionary, checklist) and about 17 shell/grep searches.

**Status:** DONE_WITH_CONCERNS
**Summary:** Adj-2/Q1 strings and wiring pass in both apps. One real defect: the round filter label repeats "Vòng loại" (use-round-options.ts:36). The unknown-code fallback widened for non-generated R-codes (custom ranking stage codes only).
**Concerns/Blockers:** The bracket-view prefix duplication needs a user call (Q1 scope). Long-label wrap in the bracket header and on print sheets needs a browser. No calibration was shown to this checker.
