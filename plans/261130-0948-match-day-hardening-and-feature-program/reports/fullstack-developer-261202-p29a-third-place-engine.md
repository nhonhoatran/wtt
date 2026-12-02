# P29a implementer report: third-place structure, reopen cascade, ranking stage

Saved by the lead from the implementer's hand-back. Worktree F:\wtt-wt\p29a (w5/p29a), engine only.

## Files
| File | Lines |
|---|---|
| competition-engine `derive-matches.ts` | 176 |
| competition-engine `derive-matches.test.ts` | 189 |
| competition-engine `reopen-impact.ts` | 127 |
| competition-engine `reopen-impact.test.ts` | 194 |
| competition-engine `reopen-impact-third-place.test.ts` | 65 (new, approved by the lead) |
| ranking-engine `stage-reached.ts` | 71 |
| ranking-engine `stage-reached.test.ts` | 169 |

## Design
- **3P structure:** `addThirdPlaceMatch(draw)` returns a copy.
  - Round `{number: last + 1, code: 3P}`, with one match spliced just before the final's, so the final keeps the highest match number.
  - Sides are `LOSER_OF` SF order 1 and 2. Each SF gets `loserNext {roundNumber: last + 1, orderInRound: 1, side 1|2}`.
  - Throws `CANNOT_PLACE` when size < 4, when there are fewer than 2 rounds, or when a semifinal is a BYE or not SCHEDULED.
  - `deriveMatches` is unchanged: P27c calls `addThirdPlaceMatch` when the flag is on.
- **Reopen:**
  - `resultGoesAway` removes the winner from `nextMatch` or the seats, and the loser from `loserNextMatch` (`ImpactCell.viaLoser`).
  - Cases covered: SF reopen with 3P unplayed, 3P OFFICIAL, 3P walkover settled; QF reopen whose winner lost the SF; a 3P that never got the loser.
- **Ranking (Q2 = A):** `lastOfficial` skips 3P, so both SF losers stay at SF. An entry with only a 3P match gets null. `isNoShow` is unchanged and still counts a played 3P.

## Tests
- **Red first:** 12 new tests failed on HEAD (derive 5, reopen 4, stage 3).
- **Green after:**
  - competition-engine: 22 files, 267 tests.
  - ranking-engine: 42 tests.
  - Typecheck: engine, ranking, worker and API.
- **No-3P draws:** unchanged. The old tests pass untouched.

## Open
- P29b restores `{type: 'LOSER_OF', matchNo}` using `viaLoser`.
