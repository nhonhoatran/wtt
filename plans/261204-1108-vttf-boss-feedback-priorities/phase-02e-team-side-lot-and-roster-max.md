# Phase 02e — Team ties: A-B-C / X-Y-Z side by lot and roster maximum per sub-event (Group V2-B)

**Status: gated on v2/b-int (48a24b3, 2026-12-06), awaiting owner review before merge into main** · **Priority P1** · **Effort ~2 d** · **Schema migration: YES** (additive: `SubEvent.teamSideByLot BOOLEAN NOT NULL DEFAULT false`, `SubEvent.teamRosterMax INT NULL` + CHECK, `Match.teamAbcSide INT NULL` + CHECK)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-02e-team-side-lot-and-roster-max.md`
Blocked by: 02a (owns `audit-log-labels.ts` label `match.tieSides.set`; moved `Draw` out of `draws-and-matches.prisma`). Parallel with 02b (file-disjoint). Migration order in V2-B: 02b, **then 02e**.

## Context Links
- Rules (PDF/boss notes B3): before each tie the teams draw lots for A-B-C or X-Y-Z; roster of 5, 3 play. Today side 1 is always A-B-C and Corbillon/Olympic-style presets cap the roster at 4 (`apps/api/src/modules/teams/team-roster.service.ts:31-35`).
- Presets/helpers: `packages/shared/src/team-tie-formats.ts` (`side1Slots` = A-B-C letters, `rubberSlots`, `rubberPlayerIds`, `slotsUsedBy`), `packages/shared/src/team-contract.ts` (`TieView`, `RubberView`, `TEAM_ERROR_CODES`, `TEAM_AUDIT_ACTIONS`).
- Call sites of the side → letters mapping: `apps/api/src/modules/match-results/{tie-lineup.service.ts:25,tie-rubber.service.ts:52}`, `apps/api/src/modules/matches/tie-view.ts:53,68-73`, `apps/api/src/modules/public-competition/public-tie-detail.ts:59-81`, `apps/api/src/modules/scheduling/match-sheets.service.ts:18-76`, `apps/admin/src/pages/results/{tie-lineup-editor.tsx:28-29,tie-rubber-labels.ts:31}`.
- Sub-event switches: `apps/api/src/modules/sub-events/{sub-event-dtos.ts,sub-event-items.ts,sub-event-team-rules.ts,sub-event-rules-lock.ts:8,sub-events.service.ts:120}`, admin `apps/admin/src/pages/event-hub/{sub-event-edit-modal.tsx,sub-event-labels.ts,team-roster-modal.tsx:74-82}`.
- Behaviour: `docs/match-results.md` "Trận đồng đội (W7)"; lock order `docs/architecture-data-and-media.md` "Thứ tự khóa W7". W8 37a (landed in V0) pinned tie lifecycle/scoring policy (`apps/api/test/team-tie-scoring-policy.e2e-spec.ts`) — must stay green.

## Overview
`SubEvent.teamSideByLot` lets BTC record, per tie, which team (match side) took A-B-C. Line-up slots, rubber pairings, locks, sheets and public tie pages then follow that side; results (`winnerSide`) stay relative to match sides, so scoring/standings are untouched. `SubEvent.teamRosterMax` overrides the preset roster maximum (up to 5).

## Key Insights
- Store the lot as `Match.teamAbcSide` (1 | 2, null = side 1 = today). Line-up rows keep `side` = match side; only the **letters** allowed per side change. One pure mapping in shared covers every call site.
- `rubberSlots(format, n, abcSide = 2)` = template sides swapped (`{side1: rubber.side2, side2: rubber.side1}`) → `rubberPlayerIds`/`slotsUsedBy` follow with the same default param; `abcSide` omitted = identical output (existing tests unchanged).
- Changing the side after any line-up row exists would orphan letters → refuse (409) instead of silently clearing.
- `teamSideByLot` is a competition rule → lock it with the other rule fields once a draw exists (`SUB_EVENT_RULE_FIELDS`). `teamRosterMax` stays editable but cannot go below the largest current roster.

## Requirements
```prisma
// tournament-event.prisma, SubEvent:
// TEAM only: teams draw lots for the A-B-C side before each tie (Match.teamAbcSide); false = side 1 is A-B-C.
teamSideByLot Boolean @default(false)
// TEAM only: roster maximum; null = the preset's maxPlayers.
teamRosterMax Int?
// draws-and-matches.prisma, Match:
// Team tie with SubEvent.teamSideByLot: match side that plays A-B-C; null = side 1.
teamAbcSide   Int?
```
SQL extras: `SubEvent_teamRosterMax_check` `("teamRosterMax" IS NULL OR "teamRosterMax" BETWEEN 2 AND 5)`; `Match_teamAbcSide_check` `("teamAbcSide" IS NULL OR "teamAbcSide" IN (1, 2))`.
Shared (exact): `TEAM_ROSTER_MAX_LIMIT = 5`; `effectiveRosterMax(format, override: number | null) = override ?? format.maxPlayers`; `type AbcSide = 1 | 2`; `sideSlots(format, side: TieSide, abcSide: AbcSide = 1): string[]` (= `side === abcSide ? format.side1Slots : format.side2Slots`); `rubberSlots`, `rubberPlayerIds`, `slotsUsedBy` gain a trailing `abcSide: AbcSide = 1`. `team-contract.ts`: `setTieSidesBody { abcSide: 1|2, expectedVersion }`; `TieView` + `abcSide: AbcSide; sideByLot: boolean; sidesLocked: boolean`; `TEAM_ERROR_CODES` + `'TIE_SIDES_NOT_ENABLED','TIE_SIDES_REQUIRED','TIE_SIDES_LOCKED','TEAM_ROSTER_MAX_INVALID','TEAM_ROSTER_MAX_TOO_LOW'`; `TEAM_AUDIT_ACTIONS` + `'match.tieSides.set'`.
API: `PUT /admin/matches/:id/tie-sides` (`matches.update`, umpire scope like line-up) → match detail; errors 409 `TIE_SIDES_NOT_ENABLED` "Nội dung không bật bốc thăm bên A-B-C.", 409 `TIE_SIDES_LOCKED` "Đã nhập thứ tự thi đấu. Xóa thứ tự của cả hai đội trước khi đổi bên A-B-C.", 409 `TIE_DECIDED`, 422 `NOT_A_TEAM_ENTRY`; line-up save with switch on and no lot → 409 `TIE_SIDES_REQUIRED` "Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu."; sub-event: 422 `TEAM_ROSTER_MAX_INVALID` "Số VĐV tối đa phải từ {min} đến 5.", 409 `TEAM_ROSTER_MAX_TOO_LOW` "Đội {name} đã có {n} VĐV, nhiều hơn mức mới.".

## Architecture
```
sub-event form (teamSideByLot, teamRosterMax) → PATCH sub-event (rule lock for teamSideByLot; roster guard)
tie drawer: TieSideLotPicker → PUT /matches/:id/tie-sides → loadMatchLocked → guards → Match.teamAbcSide, version+1, audit
line-up save → allowed = sideSlots(preset, side, abcSide) ; rubber save → rubberPlayerIds(..., abcSide)
tie view / public tie detail / match sheets → rubberSlots(preset, n, abcSide) → letters per match side
roster add → effectiveRosterMax(preset, subEvent.teamRosterMax)
```
Lock order unchanged: the new route uses `loadMatchLocked` (SubEvent → Draw → Group → Match) like line-up writes.

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| `SubEvent.teamSideByLot` | `false` (side 1 = A-B-C, today) | tie-sides route, line-up guard, tie view (`sideByLot`) | per-tie lot recorded in `Match.teamAbcSide` |
| `Match.teamAbcSide` | `null` (= 1) | `sideSlots`/`rubberSlots` everywhere | side 2 plays A-B-C |
| `SubEvent.teamRosterMax` | `null` (preset max) | `team-roster.service.ts`, admin roster modal | roster cap 2..5 |

## Related Code Files
- **Create:** `packages/db/prisma/migrations/<ts>_add_team_side_lot_and_roster_max/migration.sql`; `apps/api/src/modules/match-results/tie-sides.service.ts`; `apps/api/test/team-tie-side-lot-and-roster-max.e2e-spec.ts`; `apps/admin/src/pages/results/tie-side-lot-picker.tsx`; `apps/admin/test/browser/tie-side-lot.browser.mjs`
- **Modify:** DB `packages/db/prisma/schema/{tournament-event,draws-and-matches}.prisma` (Match column only) · shared `packages/shared/src/{team-tie-formats.ts,team-tie-formats.test.ts,team-contract.ts,team-contract.test.ts}` · API `apps/api/src/modules/match-results/{tie-lineup.service.ts,tie-rubber.service.ts,tie-guards.ts,admin-match-results.controller.ts,match-results.module.ts}`, `apps/api/src/modules/matches/{tie-view.ts,tie-view.test.ts,match-result-view.ts}`, `apps/api/src/modules/public-competition/public-tie-detail.ts`, `apps/api/src/modules/scheduling/match-sheets.service.ts`, `apps/api/src/modules/teams/team-roster.service.ts`, `apps/api/src/modules/entries/entry-eligibility.service.ts` (select `teamRosterMax`), `apps/api/src/modules/sub-events/{sub-event-dtos.ts,sub-event-items.ts,sub-event-team-rules.ts,sub-event-rules-lock.ts,sub-events.service.ts}`, `apps/api/src/modules/revalidation/route-tag-coverage.ts` · admin `apps/admin/src/pages/results/{tie-lineup-editor.tsx,tie-rubber-labels.ts,use-tie-actions.ts}`, `apps/admin/src/pages/event-hub/{sub-event-edit-modal.tsx,sub-event-labels.ts,team-roster-modal.tsx,tie-sheet-rubbers.tsx,match-sheets-print-page.tsx}` · client: none expected (slots come from the API) — if `apps/client/src/components/matches/tie-rubbers-table.tsx` assumes side 1 = A-B-C, fix there without new i18n keys
- **Delete:** none
- **Must not touch:** `team-tie-score.ts`, `team-tie-contribution.ts`, group standings, draw files (02b), `draws.prisma`, `apps/admin/src/resources/audit-logs/audit-log-labels.ts` (02a), `apps/admin/src/pages/results/tie-drawer-body.tsx` (175 lines; the picker mounts inside `tie-lineup-editor.tsx`), `docs/**`.

## Implementation Steps
1. **Schema + migration** (after 02b's migration is committed): add the three columns with comments (Match gets exactly two lines so `draws-and-matches.prisma` stays < 200); `--create-only --name add_team_side_lot_and_roster_max`; SQL = three `ADD COLUMN` + two CHECKs; append rollback block.
2. **Shared:** helpers above + tests (abcSide 2: FIVE_SINGLES rubber 1 → `{side1: ['X'], side2: ['A']}`; `rubberPlayerIds` takes side 1's X player; free doubles symmetric; `slotsUsedBy(format, 2, 'A', 2)` = `[1, 4]`; omitted `abcSide` = old outputs); contract bodies/views/codes.
3. **API sub-event:** DTO (`teamSideByLot?: boolean`, `teamRosterMax?: int|null`); `sub-event-team-rules.ts` refuses both on non-TEAM disciplines (`TEAM_FORMAT_NOT_ALLOWED`-style field error) and validates `teamRosterMax ∈ [preset.minPlayers, 5]`; `sub-events.service.ts` guard: max over the sub-event's teams of member count ≤ new value (else `TEAM_ROSTER_MAX_TOO_LOW`), audit `before` adds both; `sub-event-rules-lock.ts` adds `teamSideByLot` to `SUB_EVENT_RULE_FIELDS`.
4. **API roster:** `entry-eligibility.service.ts` `loadSubEvent` selects `teamRosterMax` (`SubEventRules`); `team-roster.service.ts` `maxPlayers` → `effectiveRosterMax(format, subEvent.teamRosterMax)` (message unchanged "Đội đã đủ {n} VĐV, tối đa của thể thức này" → "…tối đa của nội dung này" only when the override is set).
5. **API tie:** `tie-sides.service.ts` (`MatchWriteRunner` + `assertMayWrite` like `tie-lineup.service.ts`): load locked match; guards (team tie, switch on, not OFFICIAL, no `TeamTieLineup` rows for the match, `expectedVersion`); set `teamAbcSide`, bump version, audit `match.tieSides.set {before, after}`; route + module; tag rule `'PUT /admin/matches/:id/tie-sides': tags('match.saveProgress')` (rubber letters are public). `tie-lineup.service.ts` uses `sideSlots(preset, side, abcSide)` and the `TIE_SIDES_REQUIRED` guard; `tie-rubber.service.ts`, `tie-view.ts` (`lockedSlotsOf`, rubbers, `abcSide/sideByLot/sidesLocked`), `match-result-view.ts` (select `teamAbcSide`, `subEvent.teamSideByLot`), `public-tie-detail.ts`, `match-sheets.service.ts` (`rubberRows(teamFormat, abcSide)` + `abcPending` when switch on and no lot) pass `abcSide`.
6. **Admin** — first `ui-consistency:finding-patterns` (sub-event modal switches, tie drawer controls, Radio usage). Sub-event modal (TEAM only): Switch "Bốc thăm bên A-B-C / X-Y-Z từng trận" (extra "Tắt: đội bên trái luôn là A-B-C. Khóa khi nội dung đã có nhánh."), InputNumber "Số VĐV tối đa mỗi đội" (placeholder "Theo thể thức ({max})", min = preset min, max 5, allowClear). `tie-side-lot-picker.tsx` above the two columns when `tie.sideByLot`: Radio.Group "Đội chọn A-B-C" with the two team names + Button "Lưu kết quả bốc thăm"; when `sidesLocked` → text "{team} đánh A-B-C"; before the lot the line-up columns show Alert info "Nhập kết quả bốc thăm bên A-B-C trước." `tie-lineup-editor.tsx` uses `sideSlots(preset, side, tie.abcSide)`; `tie-rubber-labels.ts` `lineupsReady` uses it too; `use-tie-actions.ts` adds `setSides`. `team-roster-modal.tsx` uses `effectiveRosterMax`. Sheet: `tie-sheet-rubbers.tsx` shows "Bên A-B-C: ☐ {đội 1}  ☐ {đội 2}" when `abcPending`. Last: `ui-consistency:verifying` (desktop + 390 px).

## Todo List
- [x] migration + rollback rehearsed · [x] shared mapping + tests · [x] sub-event switches + guards · [x] roster max · [x] tie-sides route + line-up/rubber/view/public/sheet wiring · [x] admin UI (finding-patterns → verifying; UI check closed)

## Success Criteria
- **F** `team-tie-formats.test.ts` / `team-contract.test.ts`: cases in step 2; `effectiveRosterMax`; body shape.
- **F** `tie-view.test.ts`: abcSide 2 → rubbers' slots per match side, locked slots follow.
- **F** `team-tie-side-lot-and-roster-max.e2e-spec.ts`: switch off → line-up/rubbers/public/sheets identical to HEAD fixtures; switch on: line-up before lot 409 `TIE_SIDES_REQUIRED`; lot = 2 then side 2 saves A/B/C and side 1 X/Y/Z (letters of the other side 422 `LINEUP_INVALID`); rubber 1 players = side 2's A vs side 1's X, `winnerSide` relative to match sides, tie decides and standings/`games1` correct; change lot after a line-up row 409 `TIE_SIDES_LOCKED`; decided tie 409 `TIE_DECIDED`; umpire scope enforced; audit `match.tieSides.set`; public tie detail letters follow; `teamSideByLot` PATCH after a draft draw 409 `SUB_EVENT_HAS_DRAFT_DRAW`; roster: FOUR_SINGLES_ONE_DOUBLES with `teamRosterMax 5` accepts a 5th member, null keeps 4 (`TEAM_FULL`); 6 → 422; lowering below a roster → 409; non-TEAM sub-event refuses both fields.
- **F** browser `tie-side-lot.browser.mjs` (mocked, harness `tie-score-entry-support.mjs`): picker sends `{abcSide, expectedVersion}`; columns relabel; locked text; sub-event modal fields; roster modal shows "Đã đủ 5 VĐV".
- Regression: shared tests; `team-ties.e2e-spec.ts`, `team-tie-standings.e2e-spec.ts`, `team-tie-scoring-policy.e2e-spec.ts`, `team-tie-presets-and-umpires.e2e-spec.ts`, `team-tie-rows-cleanup.e2e-spec.ts`, `team-entries.e2e-spec.ts`, `team-sub-event-guards.e2e-spec.ts`, `public-team-events.e2e-spec.ts`, `public-team-tie-guards.e2e-spec.ts`, `cache-tags-coverage.e2e-spec.ts`; browser `tie-score-entry*.browser.mjs`, `team-roster.browser.mjs`, `team-entries.browser.mjs`; client unit.
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/shared test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run src/modules/matches/tie-view.test.ts test/team-tie-side-lot-and-roster-max.e2e-spec.ts test/team-ties.e2e-spec.ts test/team-tie-standings.e2e-spec.ts test/team-tie-scoring-policy.e2e-spec.ts test/team-tie-presets-and-umpires.e2e-spec.ts test/team-tie-rows-cleanup.e2e-spec.ts test/team-entries.e2e-spec.ts test/team-sub-event-guards.e2e-spec.ts test/public-team-events.e2e-spec.ts test/public-team-tie-guards.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/admin test && pnpm --filter @kamito/client test
node --test --test-concurrency=1 apps/admin/test/browser/tie-side-lot.browser.mjs apps/admin/test/browser/tie-score-entry.browser.mjs apps/admin/test/browser/team-roster.browser.mjs
```

## Rollback SQL (comment block; rehearse `BEGIN … ROLLBACK` + once `COMMIT` and re-deploy on `_test`)
```sql
-- 0. Only if a tie was played with teamAbcSide = 2: its line-up letters are valid only for the new code. After BTC confirms,
--    either keep the new code or clear unstarted line-ups of those ties (DELETE FROM "TeamTieLineup" WHERE "matchId" IN (…)).
--    Rosters above the preset max stay readable; old code just refuses further adds.
ALTER TABLE "Match" DROP CONSTRAINT "Match_teamAbcSide_check"; ALTER TABLE "Match" DROP COLUMN "teamAbcSide";
ALTER TABLE "SubEvent" DROP CONSTRAINT "SubEvent_teamRosterMax_check"; ALTER TABLE "SubEvent" DROP COLUMN "teamRosterMax"; ALTER TABLE "SubEvent" DROP COLUMN "teamSideByLot";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_team_side_lot_and_roster_max';
```

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A call site keeps the old side → letters mapping | M×H | Grep list in Context Links; e2e covers line-up, rubber, view, public, sheet |
| Played ties with abcSide 2 misread after code rollback | L×H | Rollback step 0; switch default off |
| `draws-and-matches.prisma` edited by 02b too | L×M | 02a moved `Draw` out; 02b edits only `draws.prisma` |
| Roster raised then lowered mid-event | L×M | `TEAM_ROSTER_MAX_TOO_LOW` guard |

## Security Considerations
- New route behind `matches.update` + W6 umpire scope inside the lock; audited. No PII added; public sees only slot letters.

## Next Steps
- Docs (after wave): `match-results.md` (side lot), `architecture-players-and-imports.md` (roster max). V4c point scoring must use `rubberSlots(…, abcSide)`.

## Unresolved questions
- Lot change after line-ups: chosen refuse (409). Alternative: clear both unstarted line-ups automatically with a confirm (+0.25 d).
- Roster upper bound 5 (boss). If BTC wants more (e.g. 6 for youth events), raise `TEAM_ROSTER_MAX_LIMIT` + CHECK (new migration).

## Lead decisions (Session 2 — override defaults above where they differ)
- Side change after line-ups: 409 (as planned). `teamRosterMax` range 2–8; BTC sets 5.
See [decisions](decisions.md).

## Gate result (2026-12-06)
- Work: `v2/02e` HEAD 48a24b3 (spec-only fix after the first gate run). Gated on `v2/b-int` (90aa025). Not merged, not pushed. Dev report: `reports/fullstack-developer-261206-p02e.md`. Review 9/10. UI check closed.
- Migration `20261206100100_add_team_side_lot_and_roster_max` (add-only; rollback rehearsed on `_test`). Migrations now 36.
- Lead decisions: roster max range 2–8 (`TEAM_ROSTER_MAX_LIMIT = 8`, CHECK 2–8); the Requirements text above still says 2–5 and is superseded. One-line `tie-drawer-body.tsx` edit (passes `onSetSides`) accepted. Reopen clears the A-B-C lot for ties whose result resets (not in spec, accepted).
- Known limits: public pages and match sheets show letters as A-B-C before the lot is recorded (`sidesPending`).
- Open for V4c: point scoring must use `rubberSlots(…, abcSide)`.
- Gate (`reports/tester-261206-v2b-regression-gate.md`): first run red on 4 `tie-side-lot.browser.mjs` tests (harness not wired) and one roster wording expectation. Fixed in 48a24b3 (spec only). Browser `tie-side-lot` 5/5 after fix; team e2e 7/7. Full admin browser rerun 329/329: gate GREEN.
