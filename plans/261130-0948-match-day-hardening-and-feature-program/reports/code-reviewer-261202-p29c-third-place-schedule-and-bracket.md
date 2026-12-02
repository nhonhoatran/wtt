# P29c code review: third-place match in auto-schedule and the public bracket

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p29c, base 47aed4f.

**Verdict: approve after one decision.** No Critical findings. A DB probe on `kamito_tt_w1p29c_test` confirmed:
- the `LOSER_OF` / 3P mapping;
- 3P ordered before the final while the semifinals are open;
- the public `thirdPlace` split.

## Important
**I1: "3P before the final" holds only while the semifinals are not official.**
- Once both SFs are OFFICIAL and 2+ tables are open, the 3P and the final get the same start.
- Probe: 3P on T1 and F on T2, both at 08:00. The −1.5 round number is only a sort key.
- Lead decision (option B): a soft ordering rule.
  - The final starts no earlier than the end of the 3P, when that 3P is playable, resolvable and scheduled in the same plan.
  - A pending or unresolvable 3P (both losers withdrew) never blocks the final.

## Minor
- **M1:** the data mapping has no unit test, and 2 of the 3 new tests pass on HEAD. Extract a pure mapping and test it. (Fix in 29c.)
- **M2:** the session-start test proves nothing. Add a "skipped before SF end + rest" case. (Fix in 29c.)
- **M3:** the optional `takes` is accepted.
- **M4:** `docs/scheduling.md:214` should say fingerprint v3. Previews made before deploy get 409 `AUTO_SCHEDULE_STALE` once. (Docs pass.)
- **M5:** an OFFICIAL SF with no confirmed loser players reserves the winner's players for the 3P. This over-reserves safely, and it clears once 29b fills the side.

## Cross-phase (P29b)
- **Reopen:** `reopen-apply.ts:69` `sourceAfterClear` must restore `LOSER_OF`, and the e2e should check the auto-schedule preview after a reopen.
- **Fill:** if `advanceLoser` clears the side source on fill like `advanceWinner`, the 3P loses its feeder link. That is harmless, but keeping the `LOSER_OF` source is more robust.

## Verified
- The fingerprint bump gives STALE with no partial write.
- The fractional round number is used only by the pending sort.
- Walkover SF, one SF official, and an SF reopened after scheduling all behave correctly.
- The public payload is unchanged for draws without 3P, and the contract is cache-compatible.

## Checks
- API typecheck and lint: clean.
- Unit tests: 41.
- e2e on the phase DB: `auto-scheduling`, `auto-schedule-apply-batch` and `public-bracket`, 17/17.
