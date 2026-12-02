# P28a implementer report: best-placed ranking and slot assignment (engine)

Saved by the lead from the implementer's hand-back. Worktree F:\wtt-wt\p28a (w5/p28a).

## Files
| File | Lines |
|---|---|
| `best-placed-ranking.ts` | 106 |
| `best-placed-ranking.test.ts` | 95 |
| `best-placed-assignment.ts` | 130 |
| `best-placed-assignment.test.ts` | 117 |
| `index.ts` | +2 exports |

The lead's scan found no invisible characters.

## Ranking
- **`bestPlacedCandidate`:** the (N+1)-th non-withdrawn row of each group.
  - It is undecided while a row at or above it has a null rank or needs a manual tiebreak.
  - A short group has no candidate.
- **`rankBestPlaced` order:**
  1. points per match (0 when nothing was played);
  2. the rule's criteria without head-to-head or lots: `GAME_RATIO`, `POINT_RATIO`, `GAMES_WON` per match (fallback: game ratio, then point ratio);
  3. a seeded lot (`createRng(\`${lotSeed}:best-placed\`)` over sorted ids, so the result does not depend on input order).
- **Outputs:**
  - `selected` = rank ≤ slots;
  - `final` only when every group is complete and decided;
  - `byLot` on every row that tied a neighbour on all criteria. Lead decision: keep it, so the UI marks every row ordered by lot.

## Assignment
- **Search:** depth-first, in rng order, capped at 20,000 nodes. Cost order: first-round clashes, then own-group slots in the same quarter (same half below size 8).
- **Count check:** `INVALID_PLACEHOLDER_FILL` when the entry count differs from the slot count.
- **Exchange (Q6):** when a clash remains, at most one swap with a `GROUP_PLACE` slot.
  - The swap is accepted only with 0 clashes and seeding, halves and firstRound issues at 0, checked on group slots only (deviation from passing `bestGroups`, per the P27a review note).
  - Otherwise `firstRoundClashes` is reported and nothing throws.

## Tests
- **Red first:** the modules were missing on HEAD.
- **Green after:** 26 best-placed tests; engine suite 23 files, 283 tests. Engine typecheck and build, API typecheck clean.
- **Exchange:** tested on real `placeGroupsInKnockout` layouts (G = 3, 4, 5, 6, 8).
- **Not asserted:** that every M = 1 clash can be fixed. When it cannot, P28b must surface the clash.

## Open (for P28b)
- Pass `allowExchange` only on a first placement, while no group slot is filled.
- Show any leftover `firstRoundClashes`.
