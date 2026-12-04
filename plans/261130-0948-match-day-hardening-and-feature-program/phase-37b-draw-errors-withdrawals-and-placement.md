# Phase 37b — Draw errors, withdrawals, and placement safety (Group AD)

**Status: pending** · **Schema migration: no planned.**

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
