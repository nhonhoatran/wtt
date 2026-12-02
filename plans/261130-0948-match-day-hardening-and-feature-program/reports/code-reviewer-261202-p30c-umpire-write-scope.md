# P30c code review: umpire write scope, chief referee rights, amend tracking

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p30c, base 8250d27.

**Verdict: approve with one Important fix.** There is no path for an umpire to write to a match that is not theirs.
- **Route audit:** only start, un-start, save-progress, confirm and check-in use `matches.update`/`confirm`.
- **Scope check:** inside the locked transaction, after the `FOR UPDATE` re-read.
- **Unknown roles:** refused by default.

## Important
**I1: an umpire can confirm an unstarted match as RETIRED with no games.**
- Probe: 200. This is a disguised walkover, and group scoring then uses `pointsUnfinishedLoss`.
- Lead decision: for an assigned-scope actor, RETIRED needs a LIVE match with at least one point; otherwise refuse with 422 `RETIRED_NEEDS_PLAY`.

## Minor and lead decisions
1. A stale foreign write gets 409 before 403. Documented only.
2. The table umpire is read twice in confirm (race). Read it once; an umpire actor freezes their own id.
3. Reopen used a heuristic that was wrong in one case. Lead decision: reopen always clears the frozen umpire (the match follows its table again; the desk can re-set an override).
4. A desk-entered walkover froze the table umpire. Lead decision: only NORMAL and RETIRED freeze.
5. The admin UI shows refused controls until 30d/30e land. Planned.
6. The e2e reset was partial. Fix it.

## Verified
- **Chief referee:** cannot force a reopen; step-up is still required.
- **Amend tracking:** `officialById` untouched, so system walkovers stay recognisable.
- **Unchanged roles:** ADMIN and RESULTS_OPERATOR.
- **Error strings:** Vietnamese.
- **Files:** all under 200 lines.
- **Checks:**
  - scan clean;
  - shared tests and build;
  - API typecheck and lint;
  - e2e 38/38 plus regression 66/66 on `kamito_tt_w1p30c_test`.
