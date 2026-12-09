# Phase 27b — Engine: knockout placement for places 1–4 and best-placed slots (Group Q)

**Status: completed** (1105e7d) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-27b-group-place-knockout-placement-engine.md`
Blocked by: P27a (P). Parallel with: P28a, P29a (other engine files). Sole owner of the files below in Q; P28a owns `competition-engine/src/index.ts`.

## Related Code Files
- **Create:** `packages/competition-engine/src/group-place-search.ts` (+ `.test.ts`), `packages/competition-engine/src/group-placement-golden.test.ts`, `packages/competition-engine/src/group-placement-properties.test.ts`
- **Modify:** `packages/competition-engine/src/{group-to-knockout-placement.ts (+ test), bye-allocation.ts (+ test), draw-preview.ts (+ test)}`
- **Delete:** none
- **Must not touch:** `index.ts` (P28a), `derive-matches.ts`, `reopen-impact.ts` (P29a), `types.ts`, `bracket-regions.ts` (P27a, read-only), `packages/ranking-engine/**`, apps.

## Context Links
- Caps today: `group-to-knockout-placement.ts:23-25` (1 or 2), bye cap `:53`, runners-up opposite half `:57-66`; `draw-preview.ts:56-57`; `bye-allocation.ts:50-66` (`maxPerHalf` single number).
- Research (planner report): ITTF has no written group→knockout placement rule; the closest is seeding 3.6.2.3 (1 top, 2 bottom, 3–4 in the middle of the halves) and 3.6.3.8 (nominees 1–2 in different halves, 3–4 in quarters other than those of the first two). The rules below are a documented convention modelled on them.
- UI checklist W5 §(A) refusal copy is Vietnamese and lives in the API (P27c); engine `DrawParamsError` stays English as a backstop.

## Overview
Priority P1. Effort M (~1.5 d). `placeGroupsInKnockout` accepts 1–4 places per group plus `bestPlacedCount` reserved slots, keeps today's exact output for 1–2 places without best-placed (draw replay for disputes), and separates players of one group as far as the bracket allows. `previewDraw` follows.

## Key Insights
- Halves are deterministic, mirroring seeding 1/4 vs 2/3: 1st and 4th of a group in one half, 2nd and 3rd in the other. Each half then needs exactly `w_H + 2·w_other` (3 places) or `2G` (4 places) slots; per-half bye caps follow from that, so a feasible split always exists.
- Quarters (size ≥ 8) are a preference: with byes given to winners first, strict quarter separation can be impossible (e.g. G = 5, 3 places, size 16). The search then relaxes quarters, never halves.
- Best-placed slots (group unknown until the groups end) are reserved facing winners without a bye first, then other group slots; their first-round opponents come from distinct groups, so any 2+ candidates from distinct groups can be assigned without a first-round rematch (P28a proves it). One slot (M = 1) may need an exchange at fill time (P28a).
- Placements are seeded (`rng`), so a stored `randomSeed` replays the draw.

## Requirements
Contract (exact; copy into P27c):
```ts
export interface GroupPlacementParams {
  groupCodes: readonly string[];      // table order; winners seeded in this order
  advancePerGroup: number;            // 1..4
  bestPlacedCount?: number;           // 0..groupCodes.length-1; slots wait for place advancePerGroup+1
  rng: Rng; scopeKey?: string; section?: number;
}
export interface GroupKnockoutDraw extends KnockoutDraw { /** Quarter separation could not be kept for every group. */ relaxed: boolean }
export function placeGroupsInKnockout(params: GroupPlacementParams): GroupKnockoutDraw;
// DrawPreviewParams += bestPlacedCount?: number (GROUP); qualifiers = groups × advance + bestPlacedCount
// allocateByePositions: maxPerHalf?: number | { top: number; bottom: number }   (number keeps today's meaning)
/** The group count previewDraw uses (explicit, else ceil(entries / max(MIN_GROUP_SIZE, groupSize))); exported so the API checks the same numbers. */
export function resolveGroupCount(entryCount: number, groupCount?: number, groupSize?: number): number;   // draw-preview.ts
```
Placement rules (Vietnamese wording for docs/UI comes from P27c/P27d):
1. Winners on `seedPositions(size, G, rng)` in group order (unchanged).
2. Byes: winners first (unchanged), then other group slots, best-placed slots last (needed only when byes > G·N, e.g. 5 groups × 1 + 4 best); per-half caps `size/2 − demand(half)`; never BYE vs BYE.
3. 2nd → half opposite own 1st (unchanged); 3rd → half of own 2nd; 4th → half of own 1st.
4. Preference: no two slots of one group in one quarter (size ≥ 8). Hard: no first-round match between two slots of one group when G ≥ 2.
5. Best-placed slots (`BEST_PLACED {place: advance+1, index: 1..M}`): facing winners without a bye in seed order, then other group slots; never two best-placed slots facing slots of the same group; best-vs-best allowed.
6. Search = seeded randomized backtracking (`group-place-search.ts`) over steps 3–5 with a node cap (50 000); strict first, then quarters relaxed (`relaxed: true`). Throw `CANNOT_PLACE` only if hard rules fail (should not happen; property test proves it for the tested range).
7. `advancePerGroup ∈ {1,2}` and `bestPlacedCount = 0`: today's code path, same rng call order (golden test).
`previewDraw` (GROUP): `advancePerGroup` 1..4; refuses `advance ≥ floor(entryCount / groupCount)` and `bestPlacedCount ≥ groupCount` (INVALID_PARAMS, English); `size = bracketSize(G·N + M)`.
Non-functional: pure, deterministic; files < 200 lines; G = 16 / 4 places and size-128 cases under 200 ms.

## Architecture
`placeGroupsInKnockout` → winners (seedPositions) → `allocateByePositions` (per-half caps) → `searchGroupPlaces` (places 2–4 + best slots, constraints checked with `groupLayoutIssues` / `halfOf` / `quarterOf` from `bracket-regions.ts`) → `deriveMatches` (unchanged). Output feeds P27c `planDraw` unchanged in shape (+ `relaxed`).

## Implementation Steps
1. On HEAD, before any edit: write `group-placement-golden.test.ts` capturing a SHA-256 of `JSON.stringify(positions)` for G = 1..8 × N = 1, 2 × seeds `['a','b','c']`; commit nothing, keep the expected hashes in the test.
2. Extend `allocateByePositions` caps (old numeric form unchanged) + tests.
3. `group-place-search.ts`: candidate slots per placement, constraint checks, backtracking with node cap, relax pass.
4. Wire into `placeGroupsInKnockout` (old path kept for N ≤ 2, M = 0); `previewDraw` limits.
5. Property tests (below); performance test; typecheck + build.

## Tests (F = must fail on HEAD)
- **F** `placeGroupsInKnockout({advancePerGroup: 3|4})` no longer throws; **F** `bestPlacedCount: 2` yields 2 `BEST_PLACED` slots with `place = advance + 1`.
- Golden: hashes for N ≤ 2, M = 0 equal the HEAD hashes (passes before and after; guards replay).
- Properties, exhaustive G = 1..8 × N = 1..4 × M = 0..G−1 × 3 seeds: positions cover 1..size once; `groupLayoutIssues(...).seeding = halves = 0`; `firstRound = 0` when G ≥ 2; best slots' first-round opponents (non-BYE, non-best) come from distinct groups; byes face winners first, best-placed slots only when byes > G·N; when `relaxed` is false `quarters = 0`; the test prints the relaxed combinations and pins them as an allowlist.
- **F** `previewDraw` GROUP: advance 3 with groups of 3 → INVALID_PARAMS; advance 3 with groups of 4 → size 16 for 5 groups; best = groups → INVALID_PARAMS; best 2 with 4 groups × 2 → size 16, 6 byes.
- Bye allocation: **F** `{ top, bottom }` caps respected; numeric cap unchanged.
- Performance: G = 16 × 4 places; G = 21 × 3 places + 5 best (size 128) under 200 ms each.

## Checks
```bash
cd /f/wtt
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/competition-engine typecheck && pnpm --filter @kamito/competition-engine build
pnpm --filter @kamito/api typecheck
```
No DB, no Redis.

## Todo List
- [x] golden hashes from HEAD · [x] per-half bye caps · [x] search + relax · [x] placement wiring · [x] preview limits · [x] property + performance tests

## Success Criteria
- Any combination of 1–4 places and up to G − 1 best-placed slots produces a valid bracket; 1st/2nd/3rd/4th of a group can meet in the semifinal at the earliest when the bracket allows, never in the first round (G ≥ 2); old draws replay identically.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Backtracking blows up on large brackets | M×M | Node cap + relaxed pass; performance test on the largest shapes |
| Hidden change to old draws | L×H | Golden hashes from HEAD; old path untouched |
| A shape where hard rules fail | L×M | Exhaustive property test; `CANNOT_PLACE` names the group |

## Security Considerations
- None (pure engine). Determinism keeps disputes replayable from the audited `randomSeed`.

## Next Steps
- P27c calls the new params; P28a assigns entries to `BEST_PLACED` slots. Docs (after Q): placement rules in `draws-and-groups.md`.

## Unresolved questions
- Q6 (placement rule) — **if Q6 = B**: drop rule 4 and the quarter search (keep halves, first-round avoidance and best-slot rule 5).
- Q3 — the engine stays generic (any `advance + 1`); the API limits best-placed to 2 per group if Q3 = B.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
