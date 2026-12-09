# Phase 29a — Engine: third-place match structure, reopen loser cascade, ranking stage (Group Q)

**Status: completed** (9d4e612) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-29a-third-place-structure-reopen-cascade-and-ranking-engine.md`
Blocked by: P27a (P). Parallel with: P27b, P28a. Never edits `competition-engine/src/index.ts` (P28a): new code goes into already-exported files.

## Related Code Files
- **Create:** none
- **Modify:** `packages/competition-engine/src/{derive-matches.ts (+ test), reopen-impact.ts (+ test)}`; `packages/ranking-engine/src/{stage-reached.ts, stage-reached.test.ts}`
- **Conditional (Q2 = B only):** `packages/ranking-engine/src/{stage-code-rows.ts, points-for-entry.ts, rule-and-points.test.ts}`
- **Delete:** none
- **Must not touch:** `index.ts`, `types.ts`, `round-codes.ts` (P27a), placement files (P27b), best-placed files (P28a), apps.

## Context Links
- Audit F14: third place needs a loser path, derive-matches + `3P`, loser advance, loser cascade in reopen-impact, ranking stage codes.
- UI checklist W5 Blocking 1: `knockoutStage` takes the last official match by `roundNumber` (`stage-reached.ts:15-31`); after a 3P match the winner gets `null` (won, not `F`) and the loser `3P` (no rule) → both drop from SF points to 0.
- Reopen walk today follows winners only (`reopen-impact.ts:95-103`, `remove` `:86-93`); BYE-derived structure `derive-matches.ts:141-197`.
- Research (planner report): ITTF World Championships give both losing semifinalists bronze (Handbook 4.1.12.4), Para events play a bronze play-off (4.7.11.2), the Olympics play a bronze medal match.
- Contract from P27a (copied): `THIRD_PLACE_ROUND_CODE = '3P'` (exported by `@kamito/shared`); `SideSource` `{type:'LOSER_OF', scopeKey, roundNumber, orderInRound}`; `MatchData.loserNext?: MatchTarget`; `ImpactMatch.loserNextMatchId: string | null`, `loserNextMatchSide: number | null`.

## Overview
Priority P1. Effort S–M (~1 d). `addThirdPlaceMatch` appends the 3P round and match to a main knockout; the reopen walk also removes a semifinal loser from the 3P match; the ranking stage ignores the 3P match (Q2 A) so both semifinal losers keep SF points.

## Key Insights
- 3P round: scope `S1`, section 1, `number = totalRounds + 1`, code `3P`. A number after the final keeps every "by round number" reader correct: admin columns put it last, `lastOfficial` picks it only for semifinal losers (finalists never play it).
- The 3P match is put in `matches` right before the final's match, so the final keeps the highest match number (`#15 Tranh hạng Ba`, `#16 Chung kết`).
- Semifinals that are BYE matches have no loser: size < 4, or size 4 with a BYE, cannot have a 3P match (`DrawParamsError('CANNOT_PLACE')`; the API refuses earlier in Vietnamese, P27c). For size ≥ 8 semifinals are never BYE matches.
- `deriveMatches` itself is unchanged: callers that re-derive (swap, place qualifiers) never pass the 3P match, and `syncDerivedMatches` leaves rows it is not given untouched.

## Requirements
Contract (exact; copy into P27c/P29b):
```ts
/** Copies `draw` and appends round `3P` (number = last round + 1) with one match whose sides are LOSER_OF the two semifinals;
 *  the semifinals get `loserNext` ({ roundNumber: last+1, orderInRound: 1, side: 1|2 }). Throws CANNOT_PLACE when a semifinal is a BYE match or size < 4. */
export function addThirdPlaceMatch(draw: KnockoutDraw): KnockoutDraw;   // in derive-matches.ts
// reopen-impact.ts
export interface ImpactCell { /* … */ /** The entry sat there as the loser of `fromMatchId` (third-place match). */ viaLoser: boolean }
```
Reopen walk: whenever a match's result goes away (the root of a non-group reopen, or a target whose effect is not CLEAR_SIDE), both its winner (`nextMatchId`) and its loser (`loserNextMatchId`) leave their next match, with the same effect rules (CLEAR_SIDE / REVERT_AUTO / RESET_RESULT, `walkoverLoser`). The 3P match has no `nextMatchId`, so the cascade stops there.
Ranking (Q2 A): `knockoutStage` ignores matches with `roundCode === THIRD_PLACE_ROUND_CODE` (from `@kamito/shared`, P27a; ranking-engine already depends on shared). Result: semifinal losers → `SF` whether or not the 3P match is played; `isNoShow` unchanged.
- **If Q2 = B:** stage `3RD` (won 3P) / `4TH` (lost 3P); MAIN frame `['W','F','SF','3RD','4TH','QF',…]`; `pointsForEntry` falls back to the `SF` rule when no rule exists for `3RD`/`4TH` (ledger keeps the real stage code); labels are added by P27d/P27e.
Non-functional: pure; files < 200 lines (derive-matches.ts ~138 → ~170).

## Architecture
P27c `planDraw` → `addThirdPlaceMatch(draw)` when the sub-event has the switch on → persistence writes `loserNextMatchId`. P29b result writes move losers; P29b reopen apply uses `viaLoser` to restore `{type:'LOSER_OF', matchNo}`. Worker ranking reads round codes unchanged (`load-sub-event-results.ts:68-79`).

## Implementation Steps
1. `addThirdPlaceMatch` + tests (sizes 4, 8, 16; size 4 with a BYE refused; match order; semifinal `loserNext` sides 1/2).
2. Reopen loser cascade + `viaLoser` + tests.
3. Ranking stage filter + tests (or Q2 B branch).
4. Typecheck/build both packages; `pnpm --filter @kamito/worker typecheck`.

## Tests (F = must fail on HEAD)
- **F** size 8: rounds R1(QF), SF, F, `3P` (number 4); 3P sides LOSER_OF SF#1/#2; SF matches carry `loserNext`; the 3P match sits before the final in `matches`.
- **F** size 4 with 4 entries works; size 4 with 3 entries → CANNOT_PLACE; size 2 → CANNOT_PLACE.
- **F** reopen SF (3P scheduled, loser seated) → cell CLEAR_SIDE on 3P with `viaLoser: true`; 3P OFFICIAL → RESET_RESULT (blocking); reopen QF whose winner lost the SF → SF RESET_RESULT plus F and 3P cells; settled walkover in 3P → REVERT_AUTO; non-3P draws produce identical cells to HEAD (existing tests unchanged).
- **F** ranking: SF loser who won the 3P → `SF` (HEAD: null); SF loser who lost the 3P → `SF` (HEAD: `3P`); finalist `F`, winner `W` unchanged; walkover loss in an only match is still a no-show.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/competition-engine typecheck && pnpm --filter @kamito/competition-engine build
pnpm --filter @kamito/ranking-engine test && pnpm --filter @kamito/ranking-engine typecheck && pnpm --filter @kamito/ranking-engine build
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/api typecheck
```
No DB, no Redis.

## Todo List
- [x] addThirdPlaceMatch · [x] reopen loser cascade · [x] ranking stage · [x] tests red → green

## Success Criteria
- A main knockout can carry a 3P match fed by the semifinal losers; reopening a semifinal frees or (forced) resets the 3P match; semifinal losers keep SF points.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A reader treats the last round as the final | M×H | Public serializer splits 3P out (P29c); champions query uses code `F` (`public-event-detail.query.ts:66`); admin columns only list it |
| Loser cascade double-counts a cell | L×M | `seen` set keyed by match:side as today; test with a forced reopen two rounds back |

## Security Considerations
- None (pure).

## Next Steps
- P27c (generation), P29b (advance, walkover, reopen apply), P29c (schedule order, public split). Docs: `match-results.md` (3P, reopen), ranking docs (SF points kept).

## Unresolved questions
- Q2 decides the ranking branch.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
