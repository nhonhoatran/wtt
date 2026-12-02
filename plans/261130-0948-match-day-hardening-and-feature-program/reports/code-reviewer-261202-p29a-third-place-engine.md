# P29a code review: third-place structure, reopen loser cascade, ranking stage

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p29a, base 34ca2c4.

**Verdict: changes requested. Two Important engine fixes, small, inside 29a's own files.**

## Important
- **I1: a withdrawn semifinalist gets SF points once a 3P exists.**
  - Where: `stage-reached.ts:41-46`. `isNoShow` counts the 3P walkover as a played match.
  - Case: BYE + SF walkover loss + 3P walkover loss gives `{MAIN, SF}` instead of null. The result also depends on whether the 3P has settled.
  - Lead decision: 3P never affects ranking. Exclude 3P from `isNoShow`, so an SF no-show who then plays the 3P also gets null.
- **I2: reopening a QUALIFYING root resets another section's qualifier through the 3P or the final.**
  - Where: `reopen-impact.ts:107-110`. A match with no `nextMatchId` looks up all seats.
  - The final path predates W5; P29a adds the more likely 3P path.
  - Lead decision: fix both. The seat lookup applies only to the root's own `nextMatchId` chain. The fix was checked in a scratch copy.

## Minor
- **M1:** make `addThirdPlaceMatch` generic, keeping `relaxed`. (29a)
- **M2:** a clear refusal when a 3P already exists. (29a)
- **M3:** `CANNOT_PLACE` is shared with other placement errors, so P27c should check the 3P shape before calling the engine and refuse with `THIRD_PLACE_TOO_SMALL`. (27c)
- **M4/M5:** stale comments. (29a)
- **M6:** BYE tests should assert codes and shapes. (29a)

## Verified
- **Refusals:** only size < 4 or size 4 with a BYE semifinal is refused. Semifinals at size ≥ 8 are never BYE (probed size 8 with 2 and 3 BYEs, size 16 with 7).
- **Numbering:**

  | Draw | Order |
  |---|---|
  | Size 4 | SF 1, SF 2, 3P 3, F 4 |
  | Size 8 | 3P 7, F 8 |
  | Size 16 | 3P 15, F 16 |

  - The reverse-order insert stores the 3P row before the semifinals that link to it.
  - Draws without a 3P are identical.
- **`viaLoser` required:** API and worker compile. The API only reads cells.
- **Ranking:** finalist F and winner W are unchanged. `@kamito/shared` is already a dependency.
- **Checks:** engine 267, ranking 42; typecheck and build; API and worker typecheck.

## Notes for P29b
- `sourceAfterClear` (`reopen-apply.ts:63-70`) restores `WINNER_OF` for `viaLoser` cells. It must restore `LOSER_OF {matchNo}`.
- `ReopenCellView.via` shows loser cells as `'ADVANCE'`. Consider a separate value or wording.
