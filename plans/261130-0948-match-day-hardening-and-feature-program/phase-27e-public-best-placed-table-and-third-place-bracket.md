# Phase 27e — Public pages: best-placed table, third-place match in the bracket (Group T)

**Status: completed** (0289ca3) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-27e-public-best-placed-table-and-third-place-bracket.md`
Blocked by: P28b, P29b (S), P29c (R). Parallel with: P27d (admin only). Sole owner of `apps/client/**` and the client dictionaries in T.

## Related Code Files
- **Create:** `apps/client/src/components/groups/best-placed-standings.tsx` (Q7), `apps/client/src/components/groups/standings-row-cells.tsx` (Q7 extraction), `apps/client/src/components/bracket/bracket-third-place.module.css` (Q7), `apps/client/tests/e2e/knockout-formats.spec.ts`, `apps/client/tests/e2e/support/knockout-formats-world.ts`
- **Modify:** `apps/client/src/components/groups/group-standings.tsx`, `apps/client/src/app/[locale]/events/[slug]/groups/[subEventCode]/page.tsx`, `apps/client/src/components/bracket/{bracket-board.tsx, bracket-round-column.tsx, bracket-round-chips.tsx, bracket-print-sheets.tsx}`, `apps/client/src/lib/bracket-derivations.ts` (round selection accepts the 3P round), `apps/client/src/i18n/{vi,en}.json`, `apps/client/tests/unit/bracket-derivations.test.ts`, `apps/client/tests/offline/bracket-print.test.ts`
- **Conditional (Q2 = B):** `apps/client/src/i18n/ranking-stage-label.ts` (+ test) for `3RD`/`4TH`
- **Delete:** none
- **Must not touch:** `apps/api/**`, `packages/**`, `apps/admin/**` (P27d), `docs/**`.

## Context Links
- **UI checklist W5** `ui-consistency-checklist-w5.md` §(E) standings page, §(F) bracket, §(G) labels, Q1 (user Q7), Q2/Q3 (user Q8), copy rows E–G.
- Code: standings table `group-standings.tsx:24,44-66` (`.qualified` row + hidden " (Đi tiếp)"), grid/legend `groups/[subEventCode]/page.tsx:52,75`, `groups-page.module.css:1-6` and `.legend`; bracket `bracket-board.tsx:38-66` (`final` from `finalMatch(rounds)`, champion `selected` from `rounds.at(-1)`), column `bracket-round-column.tsx:29-30`, chips `bracket-round-chips.tsx`, champion `data-champion` (`bracket-champion.tsx:21`), connectors `bracket.module.css:78-93` (188 lines), print pages `print-bracket-pages.ts:11`, `pickRound`/`defaultRound` `bracket-derivations.ts:129-137` (163 lines).
- API contracts (copied): `PublicBracketSection { section; rounds; thirdPlace: PublicBracketRound | null }` — `rounds` never contain the 3P round (P29c), so `finalMatch`, `nextMatchByNo`, print splitting and the champion stay correct unchanged; 3P round `number` = final + 1, `code` `3P`; sources `LOSER_OF {matchNo}` / `BEST_PLACED {place,index}` and `rounds.THIRD` labels exist (P27a); `PublicGroups.bestPlaced: { place, slots, final, rows: [{ rank, group, side, played, won, lost, matchPoints, gamesFor, gamesAgainst, qualified, byLot }] } | null` (rows `[]` until every group has a candidate row).

## Overview
Priority P2. Effort M (~2 d). The groups page gets a "{Nhì bảng | Hạng n} tốt nhất" table as the last card of the grid; the knockout bracket shows the "Tranh hạng Ba" match under the final on wide screens, as its own chip on phones, and on the final's print sheet.

## Key Insights
- Contract split means the checklist §(F) "final stays the final" and "derivations skip the 3P round" lines hold without code; this phase adds only the place where `thirdPlace` shows and lets the round chips/selection include it.
- The best-placed mark is the existing `.qualified` row style + hidden " (Đi tiếp)"; no second legend entry (§E).

## Requirements
- §(E) table (`best-placed-standings.tsx`, on `group-standings.module.css` classes): `<section aria-labelledby>` as the last item of the groups `.grid`; navy head with `h3` "{Nhì bảng | Hạng n} tốt nhất" / en "Best runners-up" | "Best place-{n} finishers"; `<caption className="visually-hidden">`; `ScrollRegion`; columns as the group tables with **Bảng/Group** after the name (kept on phones, `.wide`/`.narrow` for the rest); rendered only when `bestPlaced` is not null and has rows; not final → no marks + note in the legend style "Xếp hạng chốt khi tất cả các bảng đấu xong." / "Final once every group has finished."; groups of different sizes → note "Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận." (Q4 A); `byLot` → "Bằng chỉ số, xếp bằng bốc thăm." (Q5 A). Shared row cells extracted to `standings-row-cells.tsx` (Q7), used by both tables.
- §(F) bracket: `thirdPlace` rendered as its own `<li>` through `BracketRoundColumn` with a `thirdPlace` flag: wide screens in the final's grid column below the final, `data-third-place`, its own `.roundTitle` heading at the columns' level, no connector lines; CSS in `bracket-third-place.module.css` using only `--gap` / `--row-gap`; phones: its own chip after "Chung kết" (selection via `?round=<3P number>` accepted by `pickRound`); print: on the sheet with the final; the next-round card shows nothing for the final and the 3P round; champion card unchanged (no third place, Q8 A).
- §(G): nothing beyond P27a's labels; semifinal cells get no "Thua → Tranh hạng Ba" line; the 3P match page shows each side's "Thua trận #n" source line (match path unchanged).
- Dictionaries: new `groups.bestPlaced.*` keys (title by place, column "Bảng"/"Group", the three notes) in vi and en; nothing hard-coded.
- **Q8 "Tranh hạng 3"** wording: change `bracket.rounds.THIRD` only. **Q2 = B**: `rankingStageLabel` adds `3RD`/`4TH`.
Non-functional: tokens/custom properties only; files < 200 lines (`bracket.module.css` untouched beyond nothing; `bracket-derivations.ts` ≤ 175).

## Architecture
`groups/[subEventCode]/page.tsx` → `PublicGroups` → `GroupStandings` × n + `BestPlacedStandings`. `draws/[subEventCode]/page.tsx` → `PublicBracket` → `BracketBoard` (rounds as today + `thirdPlace` li + chip + print).

## Implementation Steps
1. Row-cells extraction; best-placed table; page wiring; dictionaries.
2. Bracket: 3P li + CSS module + chip/selection + print sheet; unit + offline print tests.
3. E2E world (admin API: GROUP_KNOCKOUT sub-event with best 2 and the switch on; play groups; place; play SFs) and spec; `ui-consistency:verifying` at 390 / 1440 (keyboard + screen reader names for the new table and li).

## Tests (F = must fail on HEAD)
- Unit `bracket-derivations.test.ts`: **F** `pickRound` accepts the 3P round number when the section has `thirdPlace`; default round unchanged.
- Offline `bracket-print.test.ts`: **F** the 3P match prints on the final's sheet; sheet count unchanged.
- E2E `knockout-formats.spec.ts`: **F** groups page shows the best-placed table with provisional note, then marks after the last group; **F** bracket shows "Tranh hạng Ba" under "Chung kết" with "Thua trận #n" placeholders, then both semifinal losers; **F** champion card names the final's winner after both matches; **F** phone viewport: 3P chip selects the match; axe clean on both pages.
- Regression: `event-pages.spec.ts`, `schedule.spec.ts`, `matchday-refresh-and-board.spec.ts`, `accessibility.spec.ts`, client unit + print suites.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:print
pnpm --filter @kamito/client exec playwright test tests/e2e/knockout-formats.spec.ts tests/e2e/event-pages.spec.ts tests/e2e/schedule.spec.ts tests/e2e/matchday-refresh-and-board.spec.ts tests/e2e/accessibility.spec.ts
```
The only DB-backed run in T; P27d's browser specs mock routes.

## Todo List
- [ ] F tests red on HEAD · [x] best-placed table + extraction · [x] 3P li/chip/print · [x] dictionaries · [ ] e2e + ui verifying

## Success Criteria
- Visitors see who goes through as best-placed and why it is provisional; the 3P match is visible and never mistaken for the final; no regression on bracket, schedule, board or accessibility specs.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Grid placement of the 3P li breaks the column layout | M×M | Own CSS module, wide and phone screenshots in ui verifying |
| ISR shows a stale table after the last group | L×M | Existing `group.standings` / `match.confirm` tags cover the group page (unchanged) |

## Security Considerations
- Public data only (same fields as group tables); no new routes.

## Next Steps
- W5 gate (lead): Lighthouse event page, full Playwright, admin full-flow. Docs after T: `public-site.md`.

## Unresolved questions
- Q4/Q5 notes depend on the answers; Q7/Q8 extractions and wording.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
