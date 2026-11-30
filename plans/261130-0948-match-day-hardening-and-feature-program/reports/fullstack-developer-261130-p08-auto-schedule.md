# P08 batched auto-schedule apply — implementation report

Worktree F:\wtt-wt\p08 (branch w1/p08-batched-auto-schedule). Not committed. Target: localhost:5433/kamito_tt_w1p08_test, Redis db 8, NODE_ENV=test.

## Files
- M `apps/api/src/modules/scheduling/auto-schedule.service.ts` (apply: `lockScheduleScope` + `writeAssignments` + `recordMany`; old `lock()` removed)
- C `apps/api/src/modules/scheduling/auto-schedule-apply.ts` (`candidateMatchIds`, `writeAssignments`, `autoScheduleStale`)
- M `apps/api/src/modules/scheduling/auto-schedule-data.ts` (result `version` no longer selected/hashed; fingerprint algorithm 1 -> 2)
- M `apps/api/src/common/audit/audit.service.ts` (`toRow` shared; `recordMany`)
- M `apps/api/test/audit-service.e2e-spec.ts` (2 recordMany cases), `apps/api/test/auto-scheduling.e2e-spec.ts` (version case -> status LIVE change, still 409)
- C `apps/api/test/auto-schedule-apply-batch.e2e-spec.ts` (5 tests)

## Before / after (30 assignments, 1 sub-event)
- Statements per apply: HEAD 93 -> 34 (incl. 3 post-commit tag reads). Per-assignment statements gone: 1 UPDATE "Match" + 1 INSERT AuditLog.
- On HEAD (tests run before the change): statement count FAIL (93), OFFICIAL-lock FAIL (409 after lock_timeout ~10 s), progress-between-preview-and-apply FAIL (409), recordMany x2 FAIL (not a function). Row-effects, stale-candidate guard and the status-change 409 pass on HEAD (regression).
- After: all pass. Regression: auto-scheduling (whole), scheduling, scheduling-edge-cases, scheduling-outputs, match-concurrency, cache-tags-coverage, audit-service, new spec = 8 files / 50 tests green.
- Lint and `@kamito/api` typecheck clean. All touched files < 200 lines.

## Deviations
1. Statement bound is <= 40 (plus exactly 1 batched UPDATE and 1 audit INSERT), not <= 20. The plan assumed 4 statements for the snapshot load; Prisma's relation fan-out makes it ~19 reads (independent of assignment count). Tried `relationLoadStrategy: 'join'` on the match read to cut them: preview returned 500 with the pg adapter, reverted. Cutting further needs a rewrite of the loader (out of scope; follow-up).
2. Fixture yields 30 assignments (all rounds of a 32-draw are plannable), not 16.
3. Fingerprint `algorithm` bumped 1 -> 2 (proposals are short-lived; old fingerprints just go stale).
4. Added a `beforeEach` reset in the new spec so tests are order-independent.

## Open issues
- Statement count of the snapshot load (see 1).
- Docs (scheduling.md) left for docs-manager per plan.
