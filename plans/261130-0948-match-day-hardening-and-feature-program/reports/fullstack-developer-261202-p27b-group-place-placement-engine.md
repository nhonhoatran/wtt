# P27b implementer report: placement of group places 1–4 and best-placed slots (engine)

Saved by the lead from the implementer's hand-back. Worktree F:\wtt-wt\p27b (w5/p27b).

## Files
All in `packages/competition-engine/src`; all under 200 lines, no invisible characters; `index.ts` unchanged (already `export *`).

| File | Lines |
|---|---|
| `group-to-knockout-placement.ts` | 159 |
| `group-to-knockout-placement.test.ts` | 110 |
| `bye-allocation.ts` | 71 |
| `bye-allocation.test.ts` | 109 |
| `draw-preview.ts` | 83 |
| `draw-preview.test.ts` | 66 |
| `group-place-search.ts` (new) | 197 |
| `group-place-search.test.ts` (new) | 57 |
| `group-placement-golden.test.ts` (new) | 76 |
| `group-placement-properties.test.ts` (new) | 91 |

## Contract
- **`placeGroupsInKnockout`:** advance 1..4 and `bestPlacedCount` 0..G−1 → `GroupKnockoutDraw` (`relaxed` flag). Best slots are `BEST_PLACED {place: advance+1, index}`.
- **BYEs:** `allocateByePositions` takes `maxPerHalf` as a number or `{top, bottom}`. New `allocateByesByQuarter`.
- **`previewDraw` GROUP:**
  - advance 1..4 plus `bestPlacedCount`;
  - refuses advance ≥ floor(entries/groups) and best ≥ groups;
  - qualifiers = groups × advance + best.
- **`resolveGroupCount`** is exported.

## Search
- **Method:** seeded backtracking, smallest domain first.
- **Passes:** strict, then relaxed. Each pass makes ≤ 36 attempts × 2,500 nodes (cap 50,000), with the BYEs re-drawn each attempt.
- **Failure:** `CANNOT_PLACE`.

## Tests
- **Red first:** 9 F tests failed on HEAD, plus the bye-cap test. All are green now.
- **Golden:** 48 SHA-256 hashes captured from HEAD (G 1..8 × N 1..2 × 3 seeds). Old draws replay byte for byte.
- **Properties:** G 1..8 × N 1..4 × M 0..G−1 × 3 seeds = 432 draws in about 0.2 s.
  - Seeding, halves and firstRound issues are 0, and quarters are 0 unless `relaxed`.
  - Best slots face opponents from distinct groups.
  - `relaxed` was never needed.
- **Performance:** G = 16 × 4, and size 128 with best slots, each under 200 ms.
- **Suites:** engine 24 files, 277 tests; typecheck, build and API typecheck clean.

## Deviations
1. The spec's claim "G = 5, 3 places, size 16 strict is impossible" is false. `relaxed` is a safety net with no positive test.
2. "Winners get BYEs first" and "a best slot does not face a BYE" are preferences, not hard rules:
   - pinned exception lists cover 12 and 6 shapes;
   - a hard rule would force first-round rematches.
3. BYE allocation is quarter-aware (`quarterByeShares`, `allocateByesByQuarter`).
4. One-group draws are exempt from the first-round rule.
5. Preview limits:
   - advance 3 with groups of 4 is valid;
   - advance 5 throws;
   - advance 3 with groups of 3 throws;
   - advance 4 with groups of 4 throws.

## For later phases
- P28a must accept a best slot facing a BYE in the 6 pinned shapes. It can rely on first-round opponents coming from distinct groups.
