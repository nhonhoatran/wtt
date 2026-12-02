# P28b code review: best-placed standings, placement, guards and views

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p28b.

**Verdict: changes requested.** No Critical findings. Placement, freeze, reopen seats, spare BYE, the rematch warning and concurrency all work.

## Important
- **I1: a MAIN withdrawal after placement reshapes the frozen table and blocks every amend.**
  - Cause: the loader reads the live `Entry.status`.
  - Probe: the seated A3 withdraws, and the tables show B3 as qualified.
  - Lead decision: the seat stays fixed, because a withdrawal after placement is a knockout withdrawal.
- **I2: the table is public from publish.**
  - Cause: zero standing rows with a null rank already exist at generation, so arbitrary "thirds" show.
  - Lead decision: a group whose stored ranks are all null has no candidate. Rows show only once every group has a computed candidate.
- **I3:** the reopen F test passed on HEAD, because nothing was seated there. Fix: assert two seated before. The mutant run shows that the line-69 change is covered.

## Minor
- **M1:** check `assertGroupNotPlaced` after `lockGroups`, to close the race with placement.
- **M2:** the spare-BYE path should release the schedule slot of an R1 match that becomes a BYE. A refill after a reopen and a withdrawal can hit STRUCTURE_LOCKED; this is rare and stays a known limit.
- **M3:** the admin WARNING_LABELS lack FIRST_ROUND_REMATCH. → P27d.
- **M4:** cleanups.
- **M5:** the tie refusal should name the group.
- **M6:** placement and reopen lock in different orders and can deadlock. This predates P28b. → W8.

## Deviations judged
- `BEST_PLACED_NOT_FINAL`: OK.
- The loader shape: OK.
- The inline amend refusal: OK.
- Spare BYEs not restored by reopen: acceptable.
- The edge spec: deterministic. It passed 8 stress runs with fresh seeds; the layouts are forced or fixable.
- The group-member swap: draft-only, so OK.

## Verified
- **Concurrency:** two groups finishing at once give one qualified third.
- **Seed:** lot seed stable; placement seed audited.
- **Public payload:** no entry ids.
- **Checks:** typecheck and lint clean; 3 new specs 9/9; regression 57/57; probe 4/4.
