# Phase 28a — Engine: best-placed ranking across groups and slot assignment (Group Q)

**Status: completed** (655f7e8; real-layout property test after P27b) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-28a-best-placed-ranking-and-slot-assignment-engine.md`
Blocked by: P27a (P). Parallel with: P27b, P29a. Sole owner of `packages/competition-engine/src/index.ts` in Q.

## Related Code Files
- **Create:** `packages/competition-engine/src/{best-placed-ranking.ts, best-placed-assignment.ts}` (+ `.test.ts` each)
- **Modify:** `packages/competition-engine/src/index.ts` (two exports)
- **Delete:** none
- **Must not touch:** `group-to-knockout-placement.ts`, `bye-allocation.ts`, `draw-preview.ts` (P27b), `derive-matches.ts`, `reopen-impact.ts` (P29a), `types.ts`, `bracket-regions.ts` (read-only), apps.

## Context Links
- Audit F14: "best thirds needs cross-group ranking and tiebreaks"; group tiebreaks `tiebreak-resolvers.ts:38-54`, `DRAW_OF_LOTS` is never resolved automatically (`:204-216`); qualified flag `group-standings-calculator.ts:123-128`; `compareRatio` (den 0 = larger) `ratio-compare.ts`.
- Research (planner report): no ITTF/TTE rule for comparing places across groups (ITTF 3.7.5 is "within a group"); UEFA Euro 2024 best thirds compare points, goal difference, goals… with equal groups; UEFA qualifying with groups of different sizes discards results against the last-placed team. Defaults below follow Q4/Q5 recommendations.
- UI checklist W5 Blocking 3, §(C)/(E) (table columns, "Chốt khi mọi bảng đấu xong.").

## Overview
Priority P1. Effort S–M (~1 d). Two pure functions: rank the candidates of place N+1 across groups (provisional until final), and assign the selected entries to the reserved `BEST_PLACED` slots so nobody meets their own group in the first round.

## Key Insights
- Candidate of a group = its (N+1)-th **eligible** row (withdrawn rows keep their rank but never qualify, as in the calculator). A group with no such row contributes nothing.
- Totals per match (Q4 A) make groups of 3 and 4 comparable using the stored standing totals only (no match reload).
- Final = every group complete and every candidate decided (no unresolved manual tie at or above its row). Selection then is `rank ≤ slots`.
- Ties: Q5 A = seeded lot from the GROUP draw's `randomSeed` (`${seed}:best-placed`), sorted by entryId before the shuffle so a recompute gives the same order; `byLot` marks rows whose order the lot decided.
- Assignment: only first-round clashes matter for fairness; with ≥ 2 reserved slots facing distinct groups a clash-free assignment always exists (each slot excludes at most one candidate; Hall's condition). One slot (M = 1) can clash: then, on a first placement only, exchange the best-placed slot with another unfilled group slot that keeps `groupLayoutIssues(...).seeding/halves/firstRound` at zero.

## Requirements
Contract (exact; copy into P28b):
```ts
export interface BestPlacedTotals { played: number; won: number; lost: number; matchPoints: number;
  gamesFor: number; gamesAgainst: number; pointsFor: number; pointsAgainst: number }
export interface StandingLike extends BestPlacedTotals { entryId: string; rank: number | null; needsManualTiebreak: boolean }
/** rows in rank order; returns the (advance+1)-th eligible row and whether its place is settled. */
export function bestPlacedCandidate(rows: readonly StandingLike[], advancePerGroup: number, withdrawnIds: ReadonlySet<string>):
  { candidate: (BestPlacedTotals & { entryId: string }) | null; decided: boolean };
export interface BestPlacedGroupInput { group: string; complete: boolean; decided: boolean; candidate: (BestPlacedTotals & { entryId: string }) | null }
export interface BestPlacedInput { groups: readonly BestPlacedGroupInput[]; slots: number; criteria: readonly TiebreakCriterion[]; lotSeed: string }
export interface BestPlacedRow extends BestPlacedTotals { entryId: string; group: string; rank: number; selected: boolean; byLot: boolean }
export interface BestPlacedResult { rows: BestPlacedRow[]; final: boolean }
export function rankBestPlaced(input: BestPlacedInput): BestPlacedResult;

export interface BestPlacedAssignmentInput {
  positions: readonly BracketPositionData[]; size: number; groupCodes: readonly string[];
  entries: readonly { entryId: string; group: string }[];   // selected, best first
  rng: Rng; allowExchange: boolean;                          // true only when no group slot of the draw holds an entry yet
}
export interface BestPlacedAssignment { positions: BracketPositionData[]; exchanges: { from: number; to: number }[]; firstRoundClashes: number; separationKept: boolean }
export function assignBestPlaced(input: BestPlacedAssignmentInput): BestPlacedAssignment;
```
Ranking order (Q4 A): (1) match points per match (`played = 0` → 0, never den 0); (2) the sub-event rule's criteria in order, skipping `HEAD_TO_HEAD_*` and `DRAW_OF_LOTS`, with `GAME_RATIO` = gf/ga, `POINT_RATIO` = pf/pa, `GAMES_WON` = gf/played; if none remain: `GAME_RATIO`, `POINT_RATIO`; (3) seeded lot. Ratios via `compareRatio`.
Assignment: filled slots keep `sourceRef` (`BEST_PLACED`) and get `source: 'ENTRY'`, `entryId` (same shape `fillGroupPlaces` produces); search permutations with `rng` order (cap 20 000 nodes); objective lexicographic (first-round clashes, quarter/half separation from own group); exchange step as in Key Insights; `firstRoundClashes > 0` only when no exchange is allowed or none exists.
- **If Q4 = B** (drop results vs last-placed): add `withoutLastPlaced(contributions, rows)` helper returning adjusted totals for groups larger than the smallest; `rankBestPlaced` unchanged (input totals already adjusted); per-match order (1) becomes plain match points.
- **If Q5 = B** (manual): no lot; return `needsManualTiebreak` for a tie block straddling `slots`, accept `manualOrder: Record<entryId, rank>` (valid only while the block is unchanged), `final` false until resolved.
Non-functional: pure, deterministic, < 200 lines per file.

## Architecture
API (P28b) reads stored `GroupStanding` rows per group + completeness → `bestPlacedCandidate` per group → `rankBestPlaced` → (a) `qualified` flags, (b) admin/public tables, (c) `assignBestPlaced` at "Đưa người đi tiếp vào nhánh chính" → `fillGroupPlaces` → `deriveMatches`.

## Implementation Steps
1. `bestPlacedCandidate` + tests (withdrawn, unresolved tie, short group).
2. `rankBestPlaced` with criteria mapping, per-match ratios, seeded lot, final flag + tests.
3. `assignBestPlaced` search + exchange + tests (exhaustive small cases).
4. Index exports; typecheck, build.

## Tests (F = must fail on HEAD — files do not exist)
- **F** candidate: rows [A,B,C,D] N = 2 → C; C withdrawn → D; tie at ranks 2–3 unresolved → `decided: false`; group of 2 eligible → null.
- **F** ranking: groups of 3 and 4 — a 3rd with 4 pts/3 played (1.33) beats 2 pts/2 played (1.0); equal per-match points → game ratio; `played 0` never ranks first; full tie → lot, same order on a second call, `byLot` true; not final while one group incomplete (rows still ranked).
- **F** criteria mapping: rule `[HEAD_TO_HEAD_POINTS, POINT_RATIO, GAME_RATIO, DRAW_OF_LOTS]` orders by point ratio before game ratio.
- **F** assignment, exhaustive for placements from `placeGroupsInKnockout` (P27b may not be merged: build the positions in the test by hand for G = 2..6, N = 1..2, M = 1..G−1 and every candidate-group combination): `firstRoundClashes = 0` with `allowExchange: true`; M ≥ 2 never needs an exchange; exchanges keep `groupLayoutIssues` seeding/halves/firstRound at 0; deterministic for a seed.
- **F** `allowExchange: false` and an unavoidable clash → `firstRoundClashes = 1`, no throw.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/competition-engine typecheck && pnpm --filter @kamito/competition-engine build
```
No DB, no Redis.

## Todo List
- [x] candidate · [x] ranking + lot · [x] assignment + exchange · [x] exports · [x] exhaustive tests

## Success Criteria
- The same inputs always give the same table and the same slots; groups of different sizes compare per match; no best-placed player meets their own group in the first round on a first placement.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Per-match points favour a 3rd who beat a weak 4th (Q4 A trade-off) | M×L | Stated in a note under the table; Q4 B available |
| Exchange moves a placeholder the public already saw | L×L | First placement only; audit lists the exchange (P28b) |
| Lot not reproducible | L×M | Seeded from the stored draw seed; input sorted by entryId |

## Security Considerations
- The lot seed is never sent to clients; only `byLot` is public.

## Next Steps
- P28b wires these into standings sync, placement, guards and views.

## Unresolved questions
- Q4 and Q5 branches as above; Q3 does not change this phase (generic place).

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
