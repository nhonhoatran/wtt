# Phase 33b — Admin: tie drawer (line-ups, rubbers), team standings column, tie sheets (Group AA)

**Status: completed** (b99dd4b) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-33b-admin-tie-drawer-rubbers-standings-and-sheets.md`
Blocked by: 32b (routes, `tie`, `isTie`), 33a (`ENTRY_NAME_TITLES`). Runs alone in AA. Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w7.md` (E), (F), (G), (H).

## Related Code Files
- **Create:** `apps/admin/src/pages/results/{tie-drawer-body.tsx, tie-lineup-editor.tsx, tie-rubbers-table.tsx, tie-rubber-score-panel.tsx, use-tie-actions.ts}`; `apps/admin/src/pages/event-hub/tie-sheet-rubbers.tsx`; `apps/admin/test/tie-rubber-labels.test.mjs`; `apps/admin/test/browser/tie-score-entry.browser.mjs` (+ support file if needed)
- **Modify:**
  - `apps/admin/src/pages/results/{match-types.ts (`isTie`, `tie: TieView | null`), match-score-drawer.tsx (:108 tie → `TieDrawerBody`), match-versus-panel.tsx (:41-42 caption prop), results-workspace.tsx (:66-76 `nextOnTable`: stay on the tie while it has a next rubber)}`
  - `apps/admin/src/pages/event-hub/{group-standings-columns.tsx (name title prop + "Trận con" column for TEAM), group-card.tsx, best-placed-card.tsx (pass title), match-sheets-print-page.tsx (183 lines: tie → `<TieSheetRubbers>`)}`
- **Delete:** none
- **Must not touch:** `match-drawer-body.tsx` (187 lines, unchanged), `game-score-inputs.tsx`/`game-score-phone-rows.tsx` (reused as is), `sub-event-labels.ts` (33a, read-only), API, packages, client, `docs/**`.

## Context Links
- Decisions Q1 A, Q3 A, Q4 A, Q8 A + checklist deviations: `reports/planner-261203-w7-detailing.md`.
- Checklist W7 (E): one drawer, header as is (umpire per tie), versus caption "Tính theo số trận thắng", line-up two columns (`Tag` letter + `Select` of the roster, `aria-label="{letter} · {team}"`), "Lưu thứ tự thi đấu", info Alert before line-ups, rubbers `Table size="small"`, status tags, `RowActions` "Nhập"/"Xem"; (F) list rows are ties; (G) "Trận con" column, title from `ENTRY_NAME_TITLES`; (H) one schedule item, one table.
- **Deviation (design):** rubbers are not Matches → no `?match={rubberId}`, no "← Trận đồng đội" link; "Nhập" opens `TieRubberScorePanel` inside the tie drawer (below the table), reusing `GameScoreInputs` + `MatchWinnerBox` + the abandon types by role.
- Contracts copied (31a/32b): `TieView {format, majority, score1, score2, nextRubber, lineup{side1,side2: Record<slot,playerId>}, lockedSlots{side1,side2}, rosters{side1,side2: TeamMemberView[]}, rubbers: RubberView[]}`, `RubberView {number, kind, side1Slots, side2Slots, side1Players, side2Players, state 'SCHEDULED'|'LIVE'|'OFFICIAL'|'NOT_PLAYED', resultType, winnerSide, games1, games2, games}`; `PUT /admin/matches/:id/lineup {side, slots, expectedVersion}`; `PUT /admin/matches/:id/rubbers/:number {games, resultType, winnerSide?, confirm, expectedVersion}` → `{data: MatchDetail}`; errors `LINEUP_INVALID`, `LINEUP_SLOT_LOCKED`, `LINEUP_MISSING`, `RUBBER_OUT_OF_ORDER`, `TIE_DECIDED`, `TIE_USE_RUBBERS`, W6 `MATCH_NOT_ASSIGNED`, `RESULT_TYPE_NOT_ALLOWED`, version conflict; `canEnter` (W6); group rows `rubbersFor/rubbersAgainst`; sheet item `rubbers: {number,label}[] | null`; `TEAM_TIE_FORMATS`.

## Overview
Priority P1. Effort ~2 d. The desk or the tie's umpire opens a tie from the results list, saves both orders, scores rubbers in order and sees the tie close itself when decided; group cards show rubbers; printed sheets carry a rubber grid.

## Requirements (copy exact; vi only)
- `MatchScoreDrawer`: `detail.tie` → `<TieDrawerBody>`; else `MatchDrawerBody` unchanged. Header unchanged (umpire field on the tie).
- `MatchVersusPanel` caption prop; tie: team names, `score1 – score2`, caption "Tính theo số trận thắng".
- `TieLineupEditor`: two columns (side 1 slots A/B/C(/D1,D2), side 2 X/Y/Z(/D1,D2)); each slot = `Tag` (no colour) letter (D1/D2 shown as "Đôi 1"/"Đôi 2") + `Select` of that side's roster (`aria-label="{letter} · {team}"`, `showSearch optionFilterProp="label"`); locked slots render as text; primary "Lưu thứ tự thi đấu" per side → `message.success('Đã lưu thứ tự thi đấu')`; shown as editor only when `canEnter`, else text.
- Before both line-ups have every singles slot: `Alert type="info" showIcon message="Nhập thứ tự thi đấu của hai đội trước khi nhập tỷ số"`.
- `TieRubbersTable`: columns "Trận" (`Trận {n}`) · "Thứ tự" (`A – X` / `Đôi`) · side 1 players · side 2 players · status `Tag` (`MATCH_STATUS_COLORS/LABELS`; NOT_PLAYED → default Tag "Không thi đấu", no button) · score `games1–games2` · row button as `RowActions` ("Nhập" `EditOutlined` when `canEnter` and the rubber is next or LIVE / "Xem" `EyeOutlined`).
- `TieRubberScorePanel`: title "Trận {n} · {players 1} – {players 2}"; `GameScoreInputs` (format = tie's rubber format) + `MatchWinnerBox`; buttons "Lưu" (progress, `confirm:false`) and primary "Chốt trận {n}" (`confirm:true`); abandon choices via W6 `resultTypesFor(role)` limited to `RETIRED`/`WALKOVER` (no DQ); success "Đã chốt trận {n}" or, when the tie becomes OFFICIAL, "Đã chốt trận đồng đội {score1}–{score2}"; refusals `message.error(error.message)`; version conflict → the existing conflict panel pattern (reload detail).
- After a rubber confirm the drawer stays on the tie and opens the next rubber's panel (`nextRubber`); when the tie is OFFICIAL, `nextOnTable` behaves as today.
- No tie "Chốt" button; tie walkover stays in the existing abandon modal of the header actions only while no rubber started (API refuses otherwise).
- Results list: rows are ties (API); no change besides nothing to do. Schedule cell / board `MatchBody`: unchanged (one item per tie).
- Standings: `standingsColumns(nameTitle, { rubbers })` — name title from `ENTRY_NAME_TITLES[kind]`; when TEAM, column "Trận con" `{rubbersFor}-{rubbersAgainst}` after "Thắng-Thua".
- Sheets: tie item → `TieSheetRubbers`: table rows "Trận {n}" · label · blank cells for 5 games · winner; line "Thứ tự thi đấu: A ____ B ____ C ____ / X ____ Y ____ Z ____"; non-ties unchanged.

## Implementation Steps
1. Types + drawer switch + caption prop.
2. Line-up editor; rubbers table; score panel; hook (`use-tie-actions.ts` with the two PUTs, invalidation as `use-match-actions.ts`).
3. `nextOnTable` tie rule; standings column; sheet component.
4. Unit + browser tests; ui-consistency verifying (desktop + phone width).

## Lead follow-up and verification
- Fixed all five Important review findings: tie-specific discard copy; require selected doubles players before rubber entry; disable empty progress saves; confirm before switching a dirty rubber; show version conflicts inside the abandon modal and reload the tie.
- Also handled review minors: exclude duplicate lineup picks, hide "Xem" for an unstarted inaccessible rubber, refresh the schedule after tie writes, cover `RUBBER_OUT_OF_ORDER` and `TIE_DECIDED`, show the reopened-but-decided hint, and focus/scroll to the rubber panel on phones.
- Unsaved lineup picks are included in the leave guard, survive background refetches, and remain in the editor when switching rubber panels. A stale lineup write surfaces the version conflict; explicit reload takes the newest server lineup.
- Whole-team abandon is labelled "Cả đội không đấu đủ…" to distinguish it from abandoning one rubber.
- **Intentional spec deviation:** `onConfirmed` is called only after the whole tie becomes `OFFICIAL`; confirming a non-deciding rubber keeps the drawer on the tie and opens its next rubber. No `results-workspace.tsx` change is needed.
- Verification after the fix round: admin typecheck and lint pass; admin unit tests **243/243**; focused tie and regression browser tests **71/71**, zero skipped. `git diff --check` passes; touched files remain below 200 lines. Browser tests use mocked API routes; no migration or database was run for P33b.

## Tests (F = must fail on HEAD)
- **F** `tie-rubber-labels.test.mjs`: slot labels (A – X, Đôi), state → tag text incl. "Không thi đấu".
- **F** `tie-score-entry.browser.mjs` (routes mocked, harness as `phone-score-entry-support.mjs`): tie opens `TieDrawerBody`, info alert before line-ups; save line-up sends `{side, slots, expectedVersion}`; "Nhập" on rubber 1 shows the games grid; "Chốt trận 1" sends `confirm:true`; deciding confirm shows "Đã chốt trận đồng đội 3–1" and rubber 5 "Không thi đấu" without button; `LINEUP_SLOT_LOCKED` message shown; UMPIRE without `canEnter` sees text only; phone width (390 px) usable; group card shows "Trận con"; sheet shows the rubber grid.
- Regression: `pnpm --filter @kamito/admin test`; browser `phone-score-entry*`, `officials-assignment`, `knockout-formats`, `auto-schedule`.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/tie-score-entry.browser.mjs apps/admin/test/browser/phone-score-entry.browser.mjs apps/admin/test/browser/phone-score-entry-quick.browser.mjs apps/admin/test/browser/officials-assignment.browser.mjs apps/admin/test/browser/knockout-formats.browser.mjs apps/admin/test/browser/auto-schedule.browser.mjs
```
Browser specs mock routes (no DB). A real-API run sources `PHASE_TEST_ENV`, prints the DB target and refuses non-`_test`.

## Todo List
- [x] F tests red on HEAD · [x] drawer switch + caption · [x] line-up editor · [x] rubbers table · [x] score panel · [x] next rubber · [x] standings column · [x] tie sheet · [x] ui verifying

## Success Criteria
- A tie is scored end to end from the drawer on a phone; `match-drawer-body.tsx` untouched; no file over 200 lines.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Score panel duplicates drawer logic | M×M | reuse `GameScoreInputs`, `MatchWinnerBox`, `score-draft.ts` analysis; panel holds only rubber wiring |
| Draft storage keyed by match id collides across rubbers | M×L | key drafts `{tieId}:{number}` |
| `match-sheets-print-page.tsx` passes 200 | M×L | rubber grid in its own file; page +~6 lines |

## Security Considerations
- UI hides by `canEnter`/`useCan`; the API checks scope and permissions.

## Next Steps
- Gate (W7). Docs: `match-results.md` (ties), `matchday-runbook.md` (line-up before rubber 1; reopen to fix a decided tie), `draws-and-groups.md` (team standings), `scheduling.md` (tie duration).

## Unresolved questions
- Q1 B (all rubbers): no "Không thi đấu"; a "Chốt trận đồng đội" button after the last rubber.
- Q4 B (separate tie confirm): add the button; rubbers confirm without auto-apply.
- Q8 B: checklist proposal of rubbers as their own drawer route (`?match={rubberId}`) needs rubbers as Matches (Q7 C).
