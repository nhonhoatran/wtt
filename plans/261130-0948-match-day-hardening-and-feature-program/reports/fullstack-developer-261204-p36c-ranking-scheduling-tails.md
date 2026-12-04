# P36c ranking, scheduling, session tails - report

Branch w8/p36c (worktree F:/wtt-wt/p36c, based on w8/p36a). Not pushed, not landed.

## Changes
- ranking-rules-save, ranking-snapshot-publish: runner (marks + audit in one commit; tags/enqueue after).
- ranking-lists: `updateAndEnqueue` removed; controller uses `updateRefreshed`; new hook `rankingTargets(tx, after)` in `common/crud/catalog-crud.ts` (default none); list service returns dirty sub-events read in the tx. This removes a post-commit DB read (500 risk).
- Cycle: `RankingRecomputeRequestService` + `AdminRankingJobsController` moved to new `RankingRecomputeModule` (routes unchanged, app.module registers it). No forwardRef. `RankingJobsModule` = producer only.
- auto-schedule apply: runner, P08 tx body/lock order/fingerprint v4 untouched. DB conflicts (P2034/40001/40P01/adapter) now `CONCURRENT_UPDATE_RETRY` instead of `AUTO_SCHEDULE_STALE` (behaviour change, admin UI does not branch on either code). Stale fingerprint/candidate/count stays STALE.
- scheduling.service.schedule: detail, conflicts (`forEvent(eventId, db?)`), people read in tx; `swappedMatchId` via runner `extra`.
- sessions create/update/remove: runner.
- Not done: `group-admin.respond()` (36b).

## Tests (red on old code)
Old-code run (stashed src equivalent: new specs on 36a HEAD): 5 failures = recompute enqueue failure 500, list PATCH enqueue failure 500, rules save enqueue failure 500, schedule post-commit conflict read 500, plus 1 test-cleanup artifact (job ids are random per call, dedupe by key; fixed in the spec). Unit `auto-schedule.service.test.ts` cannot pass on old (constructor/mapping; STALE vs RETRY).
Regression-only (pass on old and new, by design): burst dedupe + monotonic mark, in-tx rollback (rules, audit failure in apply), tag lookup failure warnings, swap `swappedMatchId`, loader count.
New: ranking-committed-tails (7), schedule-committed-tails (5), auto-schedule-loader-query-count (1), auto-schedule.service.test (5 unit). Updated: ranking-date-validation.test, auto-schedule-apply-batch (constructor).

## Snapshot-loader statements (loadAutoSchedule, READ COMMITTED)
- 3 matches (4 entries): 24; 31 matches (32 entries): 24. Not material, no optimisation. Pre-change loader is identical code (P08 baseline recorded there: ~19 reads loader + locks/tags, apply total <= 40).
- Guard: large <= small + 2 and <= 30.

## Checks
- tsc clean; eslint (src+test) clean.
- API e2e + unit on kamito_tt_w1p36c_test: 29 files / 162 tests pass (committed-write-runner, catalogs, cache-tags-coverage, public-refresh-wiring, all ranking-*, scheduling*, session*, auto-schedule*, plus 3 new e2e). Unit: scheduling, ranking-*, sessions, common: 20 files pass.
- Invisible-char scan: 19 files, clean. Touched files < 200 lines (max sessions.service 191).

## Notes / unresolved
1. Warning order for rules save is now [PUBLIC_REFRESH_DELAYED, RANKING_RECOMPUTE_DELAYED] (was reversed); runner contract unchanged. Admin UI does not depend on order.
2. List PATCH re-marks all currently-dirty sub-events of the list (monotonic bump) via the runner; before, it only enqueued them.
3. RankingLists/RankingRules modules still import RankingJobsModule (now unused by their providers); left to avoid wiring churn.
4. docs/code-standards runner paragraph not updated (docs-manager after W8).
