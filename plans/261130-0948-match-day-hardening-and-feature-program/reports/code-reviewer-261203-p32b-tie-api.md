# Code review: P32b, tie line-ups, rubbers, tie decision API

Worktree `F:/wtt-wt/p32b` (branch w7/p32b, uncommitted, on main f9043dc). Spec `phase-32b-tie-lineups-rubbers-and-decision-api.md`. Contracts are from the 31b and 34a "Lead follow-up" sections and plan Session 6 (Q1, Q3, Q4 and Q5, all option A).

## Verdict
**Approve after the Important fixes.** Nothing critical. The `applyOfficialResult` extraction is a verbatim move, and singles and doubles behave as before. Lock order meets the 31b contract. Every tie write bumps the version exactly once. The decision path reuses confirm. There are three Important gaps, all small to fix: a LIVE rubber can be left behind when the tie is decided, a forced reopen deletes a later tie's rubbers without auditing them, and a whole-team DQ can store game rows on a tie.

## Critical
None.

## Important

### I1. A decided tie can keep a LIVE rubber forever, and progress saves are not ordered
- **Where:**
  - `tie-rubber.service.ts:57-66`: progress accepts any rubber number.
  - `tie-rubber.service.ts:104-114`: the deciding confirm leaves the other rubbers as they are.
  - `tie-rubber.service.ts:48`: after the decision, every write to a non-official rubber returns TIE_DECIDED.
- **Repro** (FIVE_SINGLES):
  1. Save both line-ups.
  2. `PUT rubbers/4 {games: [], confirm: false}`. An empty save starts a rubber, unlike singles save-progress.
  3. Confirm rubbers 1, 2 and 3 for side 1.
- **Result:**
  - The tie is OFFICIAL 3-0, but `tie.rubbers[3].state` is `LIVE`. NOT_PLAYED applies only to SCHEDULED rows (`team-tie-score.ts:47`).
  - `lockedSlots` keeps A and Y.
  - Those two players get `hasPlayed`, so 31b refuses to remove them from the roster (`TEAM_MEMBER_HAS_PLAYED`) although they never played.
  - The public tie page shows a live rubber inside a finished tie.
  - Nothing can clear the rubber. TIE_DECIDED blocks it, reopen keeps it, and v1 has no rubber un-start.
- **Second route to the same state:** after a reopen, re-confirm a flipped rubber while a later rubber is LIVE.
- **Fix:**
  1. Order progress the same way as confirm: progress on rubber `n` needs rubbers `1..n-1` OFFICIAL. Move the loop at `:77-79` into a helper and call it from both paths.
  2. In the decided branch, before `applyOfficialResult`, run `tx.teamRubber.updateMany({ where: { matchId: m.id, status: 'LIVE' }, data: { status: 'SCHEDULED', startedAt: null, games: [] } })`. Add the reset numbers to the `match.confirm` audit `after`.
  3. Add an F test: progress rubber 4, then decide at 3. Expect rubber 4 to be NOT_PLAYED.
- With step 1, step 2 only matters on the reopen-and-flip route.

### I2. A forced reopen deletes a later tie's played rubbers and line-ups without an audit record
- **Where:**
  - `tie-guards.ts:48-51`: deletes `teamTieLineup` and `teamRubber` rows on RESET_RESULT.
  - `reopen-apply.ts:47-49`: `match.resetByReopen` `before` stores only `Game` rows. A tie has none, so the audit shows `games: []`.
- **Repro:** run the last test in `team-ties.e2e-spec.ts` (force reopen with the final LIVE). Then read the `match.resetByReopen` audit row of the final: its rubber scores and line-ups are gone. A singles reset keeps its games in the audit.
- **Fix:**
  1. Make `clearReopenedTieRows` read the rubbers (`number, status, resultType, winnerSide, games1, games2, games`) and line-ups (`side, slot, playerId`) of each RESET_RESULT tie before it deletes them.
  2. Return them keyed by matchId.
  3. Merge them into the matching `reset[i].before` as `rubbers` and `lineups` before the audit loop (`match-reopen.service.ts:90-92`).

### I3. A whole-team DISQUALIFIED confirm writes game rows and a game score on a tie
- **Where:**
  - `tie-guards.ts:32-38`: allows WALKOVER and DQ, but does not check `games`.
  - `match-result.service.ts:51-55`: then writes `Game` rows, and stores the game wins as the tie's `games1/games2`.
- **Repro:** `POST confirm {resultType: 'DISQUALIFIED', winnerSide: 1, games: [{11,3},{5,2}]}` on an unstarted tie.
- **Result:**
  - The tie stores games1/games2 as 1-0, which every list and card reads as the rubber score.
  - The tie gets Game rows, which no other tie has.
  - Standings are unaffected (`scoreTie` ignores `games`).
- **Fix:** pass `body.games` to `assertTieConfirmAllowed` and refuse a non-empty list on a tie (`tieUseRubbers`, or a `fieldError('games', …)`).

## Minor
- **M1. The tie decision skips the `matches.confirm` right.** The rubber route checks only `matches.update`, and today every role with update also has confirm (`permissions.ts:41-58`). Add `if (body.confirm && !can(actor.role, 'matches', 'confirm')) throw amendForbidden-like` so the tie decision can never bypass the confirm right if the matrix changes.
- **M2. A reopened tie shows no score.** Reopen sets the tie's `games1/games2` to null while its OFFICIAL rubbers still hold, say, 3-0 (`match-reopen.service.ts:86`). Admin lists and cards show a blank score until the next rubber confirm. Optional fix: for a tie, set them from `tieScore`.
- **M3. Dead mapping.** `group-standings.service.ts:29` maps DISQUALIFIED to RETIRED, but `saveRubberBody` cannot produce DISQUALIFIED. It is harmless; a comment or removal would make that clear.
- **M4. A line-up save can create rubbers with no line-up.** `slots: {}` deletes the side's rows but still creates rubbers (`tie-lineup.service.ts:68-70`), which bends the 31b invariant "rubbers exist only while a line-up exists". It is harmless because the 31b cleanup deletes blank rubbers. Optional fix: skip `createMany` when the tie has no line-up rows left.
- **M5. Outside the declared files.** `revalidation/route-tag-coverage.ts` is on the spec's must-not-touch list (34a owned it). The edit is needed for route coverage, and 34a is merged, so there is no conflict. Note it in the ownership matrix.
- **M6. Redundant lock.** `FOR SHARE` on TeamMember is redundant: every roster write holds the SubEvent lock, which the line-up save already holds through `loadDrawLocked`. It is harmless and was requested by the 31b contract, so keep it.
- **M7. Rosters read separately from matches.** The auto-schedule loader reads rosters in a second statement, so they are not in the same snapshot as the matches. A roster write takes no schedule lock, but the v4 fingerprint catches the change on apply. This is the same "writer outside our locks" class the P08 review accepted.
- **M8. Stray files in the main checkout.** `F:/wtt/entry-view.ts` and `F:/wtt/team-tie-api.ts` are zero-byte, untracked, and probably from a redirect. Delete them; do not `git add -A` on main.

## Verified
- **Extraction** (`match-official-apply.ts`):
  - It is the old confirm block from the OFFICIAL write to standings, unchanged:
    - umpire freeze;
    - `startedAt ?? now`;
    - version +1;
    - a group match recomputes and does not advance;
    - a knockout match advances the winner, then the loser, merging matchNos and entryIds.
  - `umpireToFreeze` now runs after the Game rows are rewritten. It reads no games, so nothing changes.
  - For a non-tie, `assertTieConfirmAllowed` returns before any query.
- **Guards:**
  - `start`, `un-start`, `save-progress` and `amend` refuse ties.
  - `confirm` on a tie allows only WALKOVER or DQ, and only with no rubber out of SCHEDULED. A whole-team WO after line-ups works: the rubber rows stay SCHEDULED and are derived as NOT_PLAYED, and 34a's started-rubber gate keeps the line-ups private.
- **Lock order:**
  - Every match write starts with `loadDrawLocked`, so `lockSubEvent` runs first: SubEvent → Draw → (Group) → Match.
  - Roster writes start with `lockTeamEntry`: SubEvent → Entry → Match (`lockEntryTies`, in id order).
  - All of them queue on the SubEvent row, so no cycle is possible with 31b roster writes, withdraw, replace or `clearUnstartedTieRows`.
  - Inside reopen, `clearUnstartedTieRows` takes only Match locks (`entry.count` takes no lock), so no sub-event or entry lock is taken while a match lock is held.
  - A reopen and a rubber save queue on the SubEvent lock. Whichever runs second fails with `MATCH_VERSION_CONFLICT`.
- **Versions:** line-up save, progress, and a non-deciding confirm each bump once. The deciding confirm bumps once, inside `applyOfficialResult`. A stale version gets 409 (tested). The 31b cleanup bump makes clients reload.
- **Decision edge cases:**
  - A flip after the tie is OFFICIAL gets TIE_DECIDED, so it must go through reopen (Q4 A).
  - The amend route refuses ties.
  - A WO rubber is allowed for the desk and refused for the umpire (RESULT_TYPE_NOT_ALLOWED, tested).
  - RETIRED needs a LIVE rubber with points for an umpire.
  - After a reopen with the majority intact, only an OFFICIAL rubber can be re-confirmed, which needs `matches.amend`. ADMIN and CHIEF_REFEREE, the only roles that can reopen, both hold it.
  - Re-deciding the tie advances the winner again (tested).
- **The reopened tie keeps its rubbers.** This is correct. The spec says "Reopen unchanged (rubbers stay…)", and Q4 A's "corrections through reopen" means fixing the wrong rubber by re-confirming it, not replaying the tie. Later ties lose a side's unstarted line-up (CLEAR) or all their rows (RESET). Both cases are tested.
- **Standings:** OFFICIAL rubbers 1..n feed `scoreTie`. A tie decided off the table (WO or DQ) is awarded the rubbers it lacks for a majority under AWARD_REMAINING. The 3-way separation by rubbers is tested.
- **Cache tags and ranking:**
  - The decision returns `mutation: 'match.confirm'`, which refreshes bracket, schedule and standings.
  - Progress, line-up and a non-deciding confirm use `saveProgress` tags. Those cover the live card and `schedule-<slug>`, which also refreshes the tie and team pages (34a).
  - The decision queues the sub-event for ranking. The worker short-circuits TEAM sub-events (`load-sub-event-results.ts:38`, Q6 A).
  - The two ROUTE_TAG_RULES are consistent.
- **Authorization:** `matches.update` is checked at the route, and `assertMayWrite` (the tie's effective umpire) runs inside the lock for both routes. An other umpire gets 403 MATCH_NOT_ASSIGNED. A re-confirm without amend gets 403 FORBIDDEN. All are tested.
- **Audit:** `match.lineup.save` (before and after slots), `match.rubber.save`, `match.rubber.confirm` (with the tie score), `match.confirm` (via rubbers), and `clearedTieNos` on reopen. The gap is I2.
- **Scheduling and sheets:** duration is the estimate × rubber count. Rosters are used as players in auto-schedule, conflicts and busy warnings. The fingerprint is algorithm 4 and includes the rosters. Sheet labels are `A – X`, `BC – YZ` and `Đôi`.
- **Rules:** all 28 changed or new files are under 200 lines (the largest is 173). A scan found no invisible or bidi characters. `tsc` and eslint are clean.
- **Tests:** 18 files and 117 tests pass on `kamito_tt_w1p32b_test` (Redis 15):
  - tie-view and auto-schedule-data unit tests;
  - the three new team-tie e2e specs;
  - match-results, amend-and-progress, concurrency, reopen, group-lifecycle, busy-warnings, chief-referee, third-place, scheduling, scheduling-outputs, auto-scheduling, group-standings-concurrency and permission-coverage.
  - umpire-score-entry was left out; it is the known flake.

## Answers
1. **A LIVE rubber cannot go back to SCHEDULED in v1. Is that acceptable?** Yes, but only together with I1: ordered progress, and LIVE rubbers reset when the tie is decided. Without I1, one mistaken save (and an empty save counts) locks slots, marks players as having played, and leaves a live rubber in a finished tie. A desk-only rubber un-start, mirroring `match.unStart`, can wait for W8 or for BTC to ask.
2. **Should progress saves be ordered too?** Yes. Progress on rubber n should need rubbers 1..n-1 OFFICIAL, using the same helper as confirm. Reasons:
   - Q4 A says rubbers are played in order.
   - The scheduling model is one table per tie, with duration = n × the estimate.
   - All rubbers share one tie version, so two rubbers LIVE at once would make two devices hit 409s on each other's saves.
3. **The umpire-score-entry fixture flake: W8, or fix now?** Fix it now, as its own `test:` commit (lead's call on ownership). It is a one-line fixture change at `umpire-score-entry.e2e-spec.ts:45`: take `matchC`/`matchD` from `sf.singles.filter((s) => s.id !== tm.matchA && s.id !== tm.matchB)`, mirroring 464cd60. The spec is in 32b's regression list and guards the umpire freeze that now runs through `applyOfficialResult`. A test that fails 75% of the time hides real regressions on that path.

## Unresolved
- Q3 A: a wrong player in the line-up of a started rubber cannot be corrected at all. Confirm BTC accepts this for v1.
- A reopened tie whose majority still stands can only close again by re-confirming an OFFICIAL rubber, which needs amend. Is a "re-apply decision" action wanted in 33b?
- After a reopen, a flip can leave OFFICIAL rubbers past the new decision point (3-2 becomes 4-1). They stay recorded and are counted in standings. Accept, or mark them as NOT_PLAYED?

**Status:** DONE_WITH_CONCERNS
**Summary:** P32b is sound: the extraction is verbatim, lock order and versions are correct, and 117/117 targeted tests pass on the phase DB. Three Important fixes are needed: I1 (unordered progress leaves a LIVE rubber in a decided tie), I2 (a forced reopen loses a later tie's rubbers from the audit) and I3 (a whole-team DQ stores games on a tie).
**Concerns/Blockers:** I1 to I3 should be fixed before merge. The umpire-score-entry fixture fix is recommended now.

## Lead follow-up (fix round)
- **Fixed, each with a test that fails without the fix:**
  - I1: progress saves are ordered, and the decision resets LIVE rubbers;
  - I2: the forced reopen audits the deleted rubbers and line-ups;
  - I3: a whole-team WO/DQ refuses games;
  - minors: rubber confirm checks matches.confirm; an empty line-up creates no rubbers; the DQ→RETIRED mapping stays, with a comment;
  - the umpire-score-entry fixture flake (sibling-free picks, 4/4 stable).
- **Result:** regression 302/302 on kamito_tt_w1p32b_test.
- **Lead decisions for v1:**
  - no rubber un-start;
  - a wrong player in a started rubber cannot be corrected;
  - after a reopen, the desk re-closes the tie by re-confirming a rubber (33b offers it to users with the amend right);
  - OFFICIAL rubbers past a new decision point stay counted.
  
  All of these are W8 candidates.
- **Also noted:**
  - the null tie score after a reopen (M2) goes to W8;
  - the auto-schedule fingerprint is now v4, so old previews go stale once after deploy;
  - 32b edited route-tag-coverage.ts, which is on the 34a list (agreed).
