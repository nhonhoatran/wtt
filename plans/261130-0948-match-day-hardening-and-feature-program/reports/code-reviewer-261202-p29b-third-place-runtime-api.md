# P29b code review: third-place runtime (loser advance, walkovers, reopen restore)

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p29b, base d4eef56.

**Verdict: approve with fixes.** No Critical findings.

## Important
**I1: a both-withdrawn 3P loses the second withdrawal after a reopen of SF1 and a re-confirm with the other winner.**
- Probe P2: the 3P became ready and playable against withdrawn B.
- Fix: `moveLoserToNext` marks any withdrawn occupant (opposite side first) after filling the slot, plus an e2e test.

## Minor
- **M1:** `collectChain` follows only `nextMatchId`, so the 3P is missing from the audit and the tags when a walkover settles inside the winner chain. Add `loserNextMatchId` (one level).
- **M2:** a both-withdrawn 3P with a slot stays SCHEDULED and counts in "pending/overdue today" and on the public schedule. Lead decision: release its schedule slot when the both-withdrawn rule applies.
- **M3:** ranking e2e for a walkover 3P and for both-withdrawn; a public box check; exports untested.

## Lead decisions
- **Reopen preview:** `ReopenCellView.via` gets `'LOSER'` (API, in the 29b fix round). The admin wording belongs to P27d.
- **Public side status:** no status field; P27e shows the sides as they are.
- **No-show SF walkover:** the loser of an SF confirmed as WALKOVER for a no-show (not withdrawn) plays a normal 3P. Intended.

## Verified
- **Concurrent SF confirms (P1):** both fill. Lock order is SubEvent → Draw, with no deadlock path.
- **ADVANCEMENT_CONFLICT:** rolls back the whole confirm.
- **Amend:** never touches the 3P.
- **Walkover orders:** all traced.
- **Undo of a settled walkover (P3):** restores `LOSER_OF`.
- **Unchanged and contained:**
  - draws without a 3P are unchanged;
  - the loser path never crosses sections;
  - ranking, champions, auto-schedule and progress ignore WALKOVER rows.
- **Checks:** API typecheck and lint; 12 e2e files, 84/84 on `kamito_tt_w1p29b_test`.
