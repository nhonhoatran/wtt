# Phase 32b — API: tie line-ups, rubber scoring, tie decision, team standings, scheduling, sheets (Group Z)

**Status: completed** (de2fd32) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-32b-tie-lineups-rubbers-and-decision-api.md`
Blocked by: 31b (team entries, `toEntryBrief` roster), 32a (engine built). Parallel with: 33a, 34b (file-disjoint). Only API e2e runner in Z.

## Related Code Files
- **Create:** `apps/api/src/modules/match-results/{tie-lineup.service.ts, tie-rubber.service.ts, tie-guards.ts, match-official-apply.ts}`; `apps/api/src/modules/matches/tie-view.ts` (+ `.test.ts`); `apps/api/test/{team-ties.e2e-spec.ts, team-tie-standings.e2e-spec.ts}`
- **Modify:**
  - `apps/api/src/modules/match-results/{admin-match-results.controller.ts (+2 routes), match-results.module.ts, match-result.service.ts (confirm → `applyOfficialResult`; tie guard), match-progress.service.ts (guard), match-amend.service.ts (guard), busy-match-warnings.ts (:10-14 team roster), match-tag-context.ts (team sides: no player slugs)}`
  - `apps/api/src/modules/matches/{match-result-view.ts (`MATCH_DETAIL_INCLUDE` + subEvent.teamFormat; `isTie`; `tie` in detail), match-query.service.ts (detail loads tie view)}`
  - `apps/api/src/modules/groups/{group-standings.service.ts (:51-60 feed `tie`, write rubbers columns), group-view.service.ts (rows carry rubbers)}`
  - `apps/api/src/modules/scheduling/{match-duration.ts (× rubber count), auto-schedule-data.ts (:26-38 team players = roster), schedule-conflict.service.ts (:24-28 roster), match-sheets.service.ts (:63-65 rubber rows)}`
  - `apps/api/test/permission-coverage.e2e-spec.ts`
- **Delete:** none
- **Must not touch:** `entries/**`, `teams/**`, `sub-events/**`, `matches/match-view.ts` (31b), public modules + `revalidation/**` (34a), packages, admin/client, `docs/**`.

## Context Links
- Decisions Q1 A (stop at majority), Q3 A (line-ups by desk/umpire), Q4 A (rubbers in order, auto decision, reopen to fix), Q5 A: `reports/planner-261203-w7-detailing.md`. Checklist Blocking 3/4/5, (E), (H).
- Confirm today `match-result.service.ts:37-75` (validate :45, Game rows :50-52, OFFICIAL :54-58, advance :60-69, standings :70); lock order `match-lock.ts:14-25` (SubEvent → Draw → Group → Match); umpire scope `match-write-scope.ts:15,21,35` (W6); runner `match-write-runner.ts:31` (tags by mutation).
- Contracts copied from 31a: `saveLineupBody`, `saveRubberBody`, `TieView`, `RubberView`, `TeamMemberView`, `TEAM_TIE_FORMATS`, `rubberSlots`, `rubberPlayerIds`, `slotsUsedBy`, `tieScore`, `tieMajority`, error codes `LINEUP_INVALID|LINEUP_SLOT_LOCKED|LINEUP_MISSING|RUBBER_OUT_OF_ORDER|TIE_DECIDED|TIE_USE_RUBBERS`, audit `match.lineup.save|match.rubber.save|match.rubber.confirm`. Engine (32a): `GroupMatchInput.tie {rubberCount, rubbers}`, rows `rubbersFor/rubbersAgainst`.

## Overview
Priority P1. Effort ~2.5 d. The desk (or the tie's umpire) saves each team's order, scores rubbers one by one; the tie becomes OFFICIAL by itself once one team has the majority, through the same advance/standings path as a normal confirm.

## Requirements
Routes (same guards as match writes: `matches.update`; W6 scope = the tie's effective umpire; versioned on the **tie** `Match.version`; response `{ data: MatchDetail }` via `MatchWriteRunner`):
- `PUT /admin/matches/:id/lineup` body `saveLineupBody` → mutation tags `match.saveProgress`. Rules: ties only (422 `NOT_A_TEAM_ENTRY` for other matches); both side entries set; slots ⊆ the preset's side slots; every player a member of that side's team; singles slots of one side distinct players (doubles slots D1≠D2); a slot used by a started rubber (`slotsUsedBy` ∩ rubbers LIVE/OFFICIAL) cannot change (`LINEUP_SLOT_LOCKED` 409); partial save allowed (D1/D2 later). First save creates the `TeamRubber` rows 1..n (SCHEDULED) if missing.
- `PUT /admin/matches/:id/rubbers/:number` body `saveRubberBody`:
  - tie not OFFICIAL (`TIE_DECIDED` 409 when decided or OFFICIAL); players of the rubber resolved (`LINEUP_MISSING` 409); `resultTypesFor(role)` (UMPIRE: no WALKOVER, W6).
  - `confirm: false` → validate with `validateProgressGames`; rubber LIVE (`startedAt`), tie LIVE + `startedAt` if SCHEDULED; tags `match.saveProgress`.
  - `confirm: true` → rubbers 1..n-1 OFFICIAL (`RUBBER_OUT_OF_ORDER` 409); `validateMatchScore` with the rubber format (= `resolveMatchFormat(tie)`); rubber OFFICIAL (`officialAt/ById`); tie `games1/games2` = `tieScore` counts; if decided → `applyOfficialResult(tx, standings, tie, { resultType: 'NORMAL', winnerSide, games1, games2 }, actor)` and tags `match.confirm` + ranking sub-event id; else tags `match.saveProgress`. Re-confirming an OFFICIAL rubber (tie not decided, e.g. after a tie reopen) needs `matches.amend`.
- `match-official-apply.ts`: the OFFICIAL write + umpire freeze + advance winner/loser + group recompute, extracted verbatim from `confirm` (:53-71) and used by both.
- `tie-guards.ts` `assertNotTie(m, action)`: `start`, `unStart`, `saveProgress`, `amend`, and `confirm` with NORMAL/RETIRED on a tie → 409 `TIE_USE_RUBBERS`. Tie `confirm` with WALKOVER/DISQUALIFIED allowed only while no rubber is LIVE/OFFICIAL (whole-team no-show). Reopen unchanged (rubbers stay; after reopen the tie is LIVE again and rubbers are editable; the next deciding rubber confirm re-applies).
- Detail/list: `MatchListItem.isTie: boolean`; `MatchDetail.tie: TieView | null` (`tie-view.ts`: rosters from team members with `hasPlayed`, lineup maps, `lockedSlots`, rubbers merged with the preset (missing rows = SCHEDULED), states via `tieScore`, `nextRubber`).
- Standings: loader passes `tie` (OFFICIAL rubbers + `TEAM_TIE_FORMATS[teamFormat].rubbers.length`) for team groups and writes `rubbersFor/rubbersAgainst`; admin group view rows carry them.
- Busy warnings / schedule conflicts / auto-schedule players: team side = roster members.
- Duration: tie = `estimatedMinutes × rubber count` (worst case; BTC tunes the match format estimate).
- Sheets: tie item gains `rubbers: { number; label: string }[]` (label "A – X", "Đôi") and no game grid; non-ties `rubbers: null`.
- Tag context: team sides contribute no player slugs (profiles do not list team rubbers, Q7 A).

## Implementation Steps
1. Extract `applyOfficialResult` (no behaviour change; `match-results.e2e-spec` green).
2. Include `teamFormat`; `isTie`; guards on existing writes.
3. Line-up service; rubber service; tie view; routes + module + permission coverage.
4. Standings loader; scheduling (duration, players, conflicts); sheets; tag context.
5. Tests.

## Tests (F = must fail on HEAD)
- **F** `tie-view.test.ts`: lockedSlots from started rubbers; NOT_PLAYED after decision; nextRubber.
- **F** `team-ties.e2e-spec.ts` (31a fixtures, FIVE_SINGLES knockout of 4 teams): line-up with a non-member → 422; duplicate singles player → 422; rubber before line-up → `LINEUP_MISSING`; rubber 2 confirm before 1 → `RUBBER_OUT_OF_ORDER`; progress → tie LIVE; 3 confirmed rubbers for side 1 → tie OFFICIAL 3–0, winner advanced to the final, rubbers 4–5 NOT_PLAYED in detail, further rubber write → `TIE_DECIDED`; slot A change after rubber 1 started → 409; `start`/`saveProgress`/`amend` on a tie → `TIE_USE_RUBBERS`; tie WALKOVER before any rubber → OFFICIAL + advance; after a rubber started → 409; reopen the semifinal tie (final not started) → LIVE, re-confirm a rubber with `matches.amend` re-decides; UMPIRE assigned to the tie's table saves a rubber, other umpire → 403 `MATCH_NOT_ASSIGNED`, umpire WALKOVER rubber → 403; stale `expectedVersion` → 409; DOUBLES_FIRST preset: rubber 1 players = B+C vs Y+Z; FOUR_SINGLES_ONE_DOUBLES: D1/D2 saved after rubber 2, then rubber 3.
- **F** `team-tie-standings.e2e-spec.ts`: group of 3 teams, ITTF rule → rows carry rubbers; 3-way tie on points separated by rubbers; sheets payload has rubber rows; busy warning when a team member is LIVE in a singles match; auto-schedule duration of a tie = 5 × estimate.
- Regression: `match-results`, `match-amend-and-progress`, `match-concurrency`, `match-reopen`, `match-group-lifecycle`, `match-busy-warnings`, `umpire-score-entry`, `chief-referee-rights`, `third-place-match`, `scheduling`, `scheduling-outputs`, `auto-scheduling`, `group-standings-concurrency`, `permission-coverage` e2e.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/matches/tie-view.test.ts test/team-ties.e2e-spec.ts test/team-tie-standings.e2e-spec.ts test/match-results.e2e-spec.ts test/match-amend-and-progress.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/match-reopen.e2e-spec.ts test/match-group-lifecycle.e2e-spec.ts test/match-busy-warnings.e2e-spec.ts test/umpire-score-entry.e2e-spec.ts test/chief-referee-rights.e2e-spec.ts test/third-place-match.e2e-spec.ts test/scheduling.e2e-spec.ts test/scheduling-outputs.e2e-spec.ts test/auto-scheduling.e2e-spec.ts test/group-standings-concurrency.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```

## Todo List
- [ ] F tests red on HEAD · [x] applyOfficialResult extraction · [x] guards · [x] line-up · [x] rubbers + decision · [x] tie view · [x] standings · [x] scheduling + sheets · [ ] coverage

## Success Criteria
- A 4-team knockout and a 3-team group are played to the end through rubber routes only; brackets advance and standings rank exactly as a normal confirm would; no singles/doubles suite changes.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Extraction changes confirm | L×H | step 1 alone, full match suites green first |
| Rubber writes contend with the tie lock | M×L | same lock order as match writes; one table per tie |
| Lineup edited mid-tie corrupts history | L×M | slot lock by started rubbers + F test |
| Files pass 200 lines | M×L | new services; controller +2 routes only |

## Security Considerations
- Same permission + W6 scope checks inside the locked write; line-up players must be members (no arbitrary player ids); audit every write with before/after.

## Next Steps
- AA: 33b admin tie drawer consumes `tie`, the two routes and `isTie`.

## Unresolved questions
- Q1 B (play all rubbers): decision waits for all rubbers or a "Chốt trận đồng đội" route; NOT_PLAYED disappears.
- Q3 B (captains submit online): a public-account route per tie; not here.
- Q4 B (separate tie confirm): `confirm` on a tie accepts NORMAL with games = rubber counts; drop the auto-apply.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
