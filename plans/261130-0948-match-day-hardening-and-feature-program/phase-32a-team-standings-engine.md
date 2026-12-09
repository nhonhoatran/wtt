# Phase 32a — Engine: team group standings (rubbers level) (Group Y)

**Status: completed** (54ba3d4) · **Schema migration: no** (columns from 31a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-32a-team-standings-engine.md`
Blocked by: 31a (X). Parallel with: 31b, 34a (file-disjoint; no DB).

## Related Code Files
- **Create:** `packages/competition-engine/src/team-tie-contribution.ts` (+ `.test.ts`); `packages/competition-engine/src/group-standings-team.test.ts`
- **Modify:** `packages/competition-engine/src/{group-match-scoring.ts (104 lines), tiebreak-resolvers.ts (86), group-standings-calculator.ts (130), group-match-scoring.test.ts, tiebreak-resolvers.test.ts, index.ts}`
- **Delete:** none
- **Must not touch:** shared (31a owns criteria + `tieScore`), API, best-placed files (team sub-events refuse best-placed, 31b), `docs/**`.

## Context Links
- Decision Q5 A (ITTF team standings): `reports/planner-261203-w7-detailing.md`.
- ITTF Handbook 3.7.5 (group order: match points; among tied, results between them: match points, then individual matches won/lost ratio for team events, games, points).
- Today: `scoreMatch` (`group-match-scoring.ts:56`) counts games/points from `match.games`; `EntryTotals` (`tiebreak-resolvers.ts:5-10`); criteria switch `:36-56`; calculator row `emptyRow` (`group-standings-calculator.ts:41-57`), `apply` (:84-94).
- 31a added `TiebreakCriterion` values `RUBBER_RATIO`, `HEAD_TO_HEAD_RUBBER_RATIO` (shared) → this switch fails typecheck until handled (exhaustive).

## Overview
Priority P1. Effort ~1 d. A tie in a team group counts for tie points (the rule's win/loss/walkover points), rubbers won/lost, games and points summed over its rubbers. Individual matches are unchanged (rubbers 0/0).

## Requirements
Exact contract (32b's loader feeds it):
```ts
// group-match-scoring.ts
export interface TieRubberInput { resultType: 'NORMAL' | 'WALKOVER' | 'RETIRED'; winnerSide: 1 | 2; games: readonly { score1: number; score2: number }[] }
export interface GroupMatchInput { /* … */ /** Team tie: its OFFICIAL rubbers (format = this match's format, i.e. the rubber format). */ tie?: { rubberCount: number; rubbers: readonly TieRubberInput[] } }
export interface MatchContribution { /* … */ rubbers1: number; rubbers2: number }
// tiebreak-resolvers.ts
export interface EntryTotals { gamesFor; gamesAgainst; pointsFor; pointsAgainst; rubbersFor: number; rubbersAgainst: number }
// RUBBER_RATIO → { num: rubbersFor, den: rubbersAgainst }; HEAD_TO_HEAD_RUBBER_RATIO → head-to-head slice rubbers
// group-standings-calculator.ts: GroupStandingRow gains rubbersFor/rubbersAgainst (0 for individual groups)
```
Rules:
- With `tie`: `rubbers1/2` = rubbers won by each side; games/points = sum over rubbers using today's per-match game counting (extract it into `countGames(games, resultType, format)` in `team-tie-contribution.ts`; a RETIRED rubber's unfinished last game is not a game won, as today). WALKOVER rubber: rubber counted; games awarded `gamesToWin(format)` × (awardedGamePoints ?? pointsPerGame) only when `unfinishedMatchScoring = AWARD_REMAINING_TO_WINNER`, else 0.
- Tie-level WALKOVER/RETIRED/DISQUALIFIED (`match.resultType`, decided at the tie): loser gets `pointsWalkoverLoss` / `pointsUnfinishedLoss` as today; with AWARD_REMAINING the winner gets the rubbers missing to `tieMajority(rubberCount)` (and their games/points as above).
- Without `tie`: identical output to today plus `rubbers1 = rubbers2 = 0` (golden tests unchanged).
- Rubber criteria on individual groups evaluate 0/0 for everyone → no split (harmless if a rule lists them).

## Implementation Steps
1. Extract `countGames` (no behaviour change; existing tests green).
2. Add tie branch + contribution fields; totals + criteria; calculator row fields.
3. Tests; `pnpm --filter @kamito/competition-engine build` (only this phase builds the engine in Y).

## Tests (F = must fail on HEAD)
- **F** `team-tie-contribution.test.ts`: 3–1 tie with games 3-0,1-3,3-2,3-1 → rubbers 3/1, games 10/6, points summed; rubber WALKOVER with/without AWARD_REMAINING; tie WALKOVER awards majority rubbers.
- **F** `group-standings-team.test.ts`: 4 teams, ITTF tiebreakers `[HEAD_TO_HEAD_POINTS, HEAD_TO_HEAD_RUBBER_RATIO, HEAD_TO_HEAD_GAME_RATIO, HEAD_TO_HEAD_POINT_RATIO, DRAW_OF_LOTS]`: three teams on equal points separated by head-to-head rubbers ratio; two teams level on rubbers separated by games ratio; `rubbersFor/Against` on rows.
- **F** `tiebreak-resolvers.test.ts`: `RUBBER_RATIO` orders; individual group with `RUBBER_RATIO` in the list → same order as without.
- Regression: whole engine suite (golden/placement tests untouched).

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/competition-engine typecheck && pnpm --filter @kamito/competition-engine lint && pnpm --filter @kamito/competition-engine test
pnpm --filter @kamito/competition-engine build
```
No DB: `PHASE_TEST_ENV` not needed.

## Todo List
- [ ] F tests red on HEAD · [x] countGames extraction · [x] tie contribution · [x] criteria · [x] calculator rows · [x] build

## Success Criteria
- Team groups rank by ITTF order with no manual tiebreak in the common 3-way tie; every pre-W7 engine test passes unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Extraction changes individual scoring | L×H | extraction first, full suite green before the tie branch |
| `group-match-scoring.ts` passes 200 lines | M×L | tie branch lives in `team-tie-contribution.ts` |

## Security Considerations
- Pure functions; none.

## Next Steps
- Z: 32b loader passes `tie` and writes `rubbersFor/Against`.

## Unresolved questions
- Q5 B (no rubbers level): skip this phase; 32b maps rubbers into `games` and rubber games into `points` (labels then mislead, points level lost).
- Q1 alternative "play all rubbers": no change here (all OFFICIAL rubbers count either way).

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
