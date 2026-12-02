---
date: 2026-12-02
status: w5-gate-green-not-pushed
plan: plans/261130-0948-match-day-hardening-and-feature-program/plan.md
---

# W5 formats: 3–4 advance, best-placed qualifiers, third-place match; gate green on 566d769

**Date**: 2026-12-02 20:45
**Severity**: High
**Component**: Draw formats (engine, draw generation API, standings and runtime, admin wizard, public bracket)
**Status**: Resolved on main locally, not pushed

## What Happened

Phases 27a–29c landed on `main` from 6b141bf to 0289ca3: 10 feature commits and one additive migration (`20261202150000_add_knockout_formats`). Fix and docs commits follow up to 9e448bf, which is docs only. The gate ran on 566d769 and was green: API 1244/1244, admin browser 202/202, client Playwright prod 225 pass / 0 fail / 33 declared skip, `test:print` 9/9 (broken since W3, fixed in P27e), and a rollback rehearsal whose diff to pre-W5 came out empty. All 8 Session-4 choices were the recommended ones. Mid-wave the user asked for the agent team to run in parallel. Worktrees plus one test DB per phase let 28b/29b and 27d/27e run at once.

## The Brutal Truth

The engine tests were green long before the engine was right. Reviewers found the real problems. P27b "passed" its tests while winners lost their BYE to a runner-up in 29 of 40 seeds. The allowlists in the placement tests were built from 3 seeds, so they hid the failures. The frustrating part is that the first reviewer pass on P28b and P29b said "approve" on HEAD. A second look found a withdrawal bug that no test covered.

## Technical Details

- P27a: knockouts with 129+ entries returned 500. Cause: 200-row chunked inserts against non-deferrable self-FKs. Pre-existing.
- P27b C1: winner E1 plays while runner-up B2 gets a BYE (29/40 seeds). I1: 21×3 threw CANNOT_PLACE on ~28% of seeds. 26-3-24 took 10.4 s, then threw.
- P28a I1: the capped DFS missed clash-free fills at size 64. Replaced with an exact min-cost (Hungarian) assignment. One recorded swap at most.
- P27c I1: a default advance of 3 or 4 locked the GROUP wizard and zeroed seed suggestions.
- P28b I1: a MAIN withdrawal after placement reshaped the frozen best-placed table. I2: that table was public from publish.
- P29a I1: a withdrawn semifinalist got SF points. I2: reopening a QUALIFYING root reset another section's seat (`reopen-impact.ts:107-110`).
- P29b I1: a both-withdrawn 3P lost its second withdrawal after SF1 was reopened and re-confirmed.
- P27e I1: the 3P sat 740 px below the final on a 16-draw and ~3100 px on a 64-draw.
- P27d I1: "Bốc lại" on a GROUP draft reset the best-placed count to 0.

## What We Tried

- Hungarian assignment instead of the capped DFS. Winner-first BYE rule plus redraw for partial tiers.
- Mutation checks on the F tests, after P28b found an F test that passed because nothing was seated.
- Seed sweeps (40 seeds, G 1..26) replacing the allowlists.
- The docs pass found that the best-placed ranking skipped "games won per match" from the user's Q4. Fixed in f87bb97.

## Root Cause Analysis

Tests were built on fixed seeds and happy paths. The rules are per-match and per-group, and the reopen and withdrawal paths cross several states at once. Nobody wrote the failing case first.

## Lessons Learned

- A green suite on HEAD proves nothing about a new rule. Write the failing probe first and check it against a mutant.
- Allowlists of "known bad" shapes from a few seeds are artefacts. Assert "always compliant or always forced" over many seeds.
- Drive-letter case broke the harness twice (W4 and W5). Compare paths case-insensitively on win32 by default.
- Background agents keep writing into worktrees. TaskStop them before the lead closes a wave.

## Next Steps

- Known limits (accepted): M=1 shapes with an unavoidable same-group first-round meeting get a FIRST_ROUND_REMATCH warning; 2 groups × 3 places forces both winners into round 1; withdrawn entries earn no ranking points.
- Owner, before deploy: run `SELECT count(*) FROM "Draw" WHERE "advancePerGroup" NOT BETWEEN 1 AND 4` (must be 0) and set `lock_timeout`. Apply the migration outside match hours.
- Owner: code rollback only before any sub-event uses 3P or best-placed slots. Old code reads `3P` as the last round. Previews made before deploy get 409 `AUTO_SCHEDULE_STALE` once.
- W8: placement and reopen lock in different orders and can deadlock (pre-existing).

## Status

Gate green on 566d769. Not pushed. W6 starts at phase 30.
