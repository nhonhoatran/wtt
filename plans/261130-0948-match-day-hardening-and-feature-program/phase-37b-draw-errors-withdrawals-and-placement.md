# Phase 37b — Draw errors, withdrawals, and placement safety (Group AD)

**Status: completed (branch w8/p37b)** · **Schema migration: no planned.**

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-37b-draw-errors-withdrawals-and-placement.md`

## Scope and files

Close the remaining W5 draw-engine follow-ups: structured `DrawParamsError` details, preserve `BEST_PLACED_SHORT` metadata, and test withdrawal/reopen and placement contention risks.

- **Modify:** `packages/competition-engine/src/` draw parameter and placement error contracts; `apps/api/src/modules/draws/` and `groups/` error serialization/lock paths; `packages/shared/` only if response detail schema needs it; focused admin/client error display if contract changes.
- **Tests:** engine draw generation/placement; API placement/reopen concurrency; serialized error body and admin preview warnings; representative large-draw timing.
- **Must not touch:** ratio policy from 37a in the same change set; broad lock-order rewrites without a deterministic concurrency reproducer.

## Requirements

1. Replace parsing English exception text with a typed `DrawParamsError` carrying stable machine-readable fields (including group/slot information needed by the UI). Preserve the existing user-facing localized sentence.
2. Preserve `BEST_PLACED_SHORT` details such as `slots` and `candidates` through the API error-detail whitelist.
3. Reproduce placement-vs-reopen lock order with a two-transaction test. If deadlock is reproduced, change to one documented lock order and test both directions; if not, record evidence and leave the code unchanged.
4. Reproduce the withdrawn-group-winner amend and reopen/refill scenarios. Keep the current result unless the failing behavior is demonstrated; do not broaden this task into a new withdrawal policy.
5. Measure API placement and `assignBestPlaced` at a large but supported shape; record fixture dimensions, elapsed time, and statement count before considering optimization.

## Validation

- Engine, API draw/group/reopen integration suites and all relevant client/admin contract tests.
- Deterministic concurrency test with lock waits bounded; `lock_timeout`/test timeout prevents hanging.
- Structured response contract test proving no required detail is dropped.
- Benchmark evidence for representative draw sizes; no claimed performance improvement without before/after data.

## Risks

Concurrency changes can deadlock existing write paths if lock order is changed locally. Use the documented SubEvent → Draw → Group order and test the full overlap.

## Exit criteria

Structured details survive API serialization; withdrawal and lock-order behavior is either corrected with regression proof or documented with a non-reproducing trace; large-shape timing is recorded.

## Implementation notes

- **Typed error (req 1, 2):** `DrawParamsError` has a third constructor argument `details` (`groups`, `advancePerGroup`, `bestPlacedCount`; default `{}`). `layoutGroupPlaces` fills it for CANNOT_PLACE; `placementFailureToHttp` reads `details.groups` instead of a regex over the English text and returns them as `groups` in the 422 body. The Vietnamese sentence is unchanged. `slots` and `candidates` added to the API `DETAIL_KEYS` and `ApiErrorBody`; `invalid()` takes optional extras. No shared/admin/client change (no consumer reads these keys yet).
- **Lock order (req 3):** not reproduced, code unchanged. Placement locks SubEvent, MAIN draw, GROUP rows; group-match reopen locks SubEvent, QUALIFYING/GROUP/MAIN draws (+ GROUP rows). Both start with the SubEvent row lock, so one waits before holding anything. `apps/api/test/draw-placement-reopen-contention.e2e-spec.ts` runs the real lock helpers in two overlapping transactions in both directions with `lock_timeout`; the waiter times out (55P03) holding nothing, then succeeds after the holder commits.
- **Withdrawal / reopen (req 4):** no failure demonstrated, no policy change. Same spec: score-only amend after a MAIN withdrawal of the group winner passes; a winner-changing amend is refused (`MATCH_WINNER_CHANGED`); reopen + replay + refill never reseats the withdrawn entry and the early refill is refused with `BEST_PLACED_NOT_FINAL` + `pendingGroups`.
- **Timing (req 5):** `apps/api/test/draw-placement-timing.e2e-spec.ts` (96 entries, 24 groups of 4, advance 2, best 8, bracket 64): placement 665-933 ms, 502 statements; `fillBestPlaced` 0.2-0.5 ms. Statement count grows with group count (about 21 per group); no optimization done.

### Lead follow-up (review fixes)

- `group-to-knockout-placement.ts` (advance 2, no free slot opposite the winner) now passes `{ groups: [group], advancePerGroup, bestPlacedCount }`, so the 422 keeps "(bảng X)". That throw is defensive and unreachable for valid shapes (probe: 2-26 groups, every best-placed count, 60 seeds, no hit), so it is covered by the API test with a constructed error, not an engine test.
- Contention spec now proves the wait: `pg_stat_activity` shows the waiter blocked on a SubEvent lock statement, 55P03 when the holder keeps its locks, and success only after the holder is released (acquired >= released). Sleep-based and always-true checks removed.
- Timing spec is opt-in: `API_TIMING=1 pnpm exec vitest run test/draw-placement-timing.e2e-spec.ts --silent=false` (about 1 minute). Statement count includes reads after commit.
- Known limit (not changed, req 4): after a reopen, refill seats the next-ranked entry in the withdrawn winner's place; this conflicts with "no lucky loser" and "best-placed holder who withdrew keeps the slot". The assertion is labelled as current behaviour; product decision needed. Admin http-client drops `groups`/`slots`/`candidates` (note only).
