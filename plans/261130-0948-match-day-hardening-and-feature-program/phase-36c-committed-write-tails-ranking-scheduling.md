# Phase 36c — Committed-write tails: ranking, scheduling, sessions (Group AC)

**Status: implemented on w8/p36c (not landed)** · **Schema migration: no** · **Depends on:** 36a/36b runner conventions; serialize edits to `CommittedWriteModule` wiring.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-36c-committed-write-tails-ranking-scheduling.md`

## Scope and files

Finish the Phase 07 runner inventory for ranking and match-day writes, including the P08 auto-schedule behavior and the two audited post-commit reads.

- **Modify:** `apps/api/src/modules/ranking-rules/ranking-rules-save.service.ts`; `ranking-snapshots/ranking-snapshot-publish.service.ts`; `ranking-lists/ranking-lists.service.ts`; `ranking-jobs/ranking-recompute-request.service.ts`; `scheduling/{auto-schedule.service.ts,scheduling.service.ts}`; `sessions/sessions.service.ts`; required module wiring and route-tag coverage.
- **Tests:** runner e2e; ranking dirty marks/queue semantics; auto-schedule stale/retry/concurrency tests; schedule/session writes and `officialBy` read cases.
- **Must not touch:** `CommittedWriteRunner`'s public warning contract without a separate focused change; unrelated ranking calculations; admin error mapping (35a).

## Requirements

1. Preserve P08's fingerprint v4 and transaction/lock order. `AUTO_SCHEDULE_STALE` means recompute the preview; `CONCURRENT_UPDATE_RETRY` means retry the write path. Do not collapse the errors.
2. Move the audited `scheduling.service.ts` post-transaction `findUniqueOrThrow` and `group-admin.respond()` equivalent into a transaction-produced view; successful writes must not become 500 because a post-commit read failed.
3. Preserve ranking recompute idempotency, monotonic dirty marks, queue deduplication, and warning response semantics.
4. Avoid module cycles around `RankingJobsModule` and `CommittedWriteModule`. If the cycle would require broad `forwardRef` wiring, keep that one path explicit and document the reason rather than hiding the dependency.
5. Measure the snapshot-loader statement count with representative event sizes and retain a bounded-query assertion. Optimize only if the measured count is material.

## Validation

- API typecheck/lint and focused API e2e on confirmed `_test` DB.
- Ranking request bursts, queue-down and after-commit failures; assert no lost dirty mark and no duplicate result.
- Auto-schedule preview/apply, concurrent schedule mutation, stale preview, rollback on transaction failure, and schedule read-after-commit failure.
- Record snapshot query counts for small and large fixtures; compare against pre-change baseline.

## Risks

- Ranking queue wiring can cycle; stale-preview behavior is operator-visible and needs separate tests for both 409 codes.
- Do not tune production query thresholds based on a tiny fixture; record measurements and set only a conservative invariant.

## Exit criteria

Transactional write response and post-commit warning semantics are correct across ranking/scheduling; auto-schedule distinguishes stale from concurrent retry; query-count evidence is recorded.

## Implementation notes

- **Ranking rules save / snapshot publish**: through `CommittedWriteRunner`. Rules, dirty marks (runner marks `rankingSubEventIds` in the same commit) and audit commit together; `rankingRules.write` / `ranking.publish` tags and the recompute enqueue follow after commit. Warning order is now refresh first, then `RANKING_RECOMPUTE_DELAYED` (runner contract, unchanged).
- **Ranking lists**: `updateAndEnqueue` is gone; the controller calls `updateRefreshed`. `CatalogCrudService` got one hook, `rankingTargets(tx, after)` (default none); `RankingListsService` returns the list's dirty sub-events read in the transaction, so the post-commit `findDirtySubEventIds` read (a 500 risk) no longer exists. The runner re-marks those ids (monotonic, harmless).
- **Recompute request / module cycle**: `CommittedWriteModule` imports `RankingJobsModule`, so a provider inside `RankingJobsModule` cannot inject the runner. Instead of `forwardRef`, `RankingRecomputeRequestService` and `AdminRankingJobsController` moved to the new `RankingRecomputeModule` (routes unchanged); `RankingJobsModule` is now the queue producer only.
- **Auto-schedule apply**: runner with the P08 transaction body unchanged (lock scope, load, fingerprint v4 compare, batched UPDATE, `recordMany`). `AUTO_SCHEDULE_STALE` stays for fingerprint / candidate / update-count mismatches. A database write conflict (P2034, 40001, 40P01, adapter write conflict) used to be reported as STALE; it is now `CONCURRENT_UPDATE_RETRY` (retry the same request), so the two codes are distinct. Behaviour change: the admin auto-schedule modal does not branch on either code (it shows the server message), so no client edit was needed.
- **Manual schedule**: match detail, conflicts (`ScheduleConflictService.forEvent(eventId, db)` now takes an optional client) and people are read in the transaction; `swappedMatchId` goes out as runner `extra`. Tags are built after commit.
- **Sessions**: create/update/remove through the runner; views from the transaction; schedule tag context built after commit. `group-admin.respond()` is Phase 36b.
- **Snapshot-loader count** (`loadAutoSchedule`, READ COMMITTED): 24 statements for 3 matches and 24 for 31 matches (baseline = result; no change made). Spec keeps `large <= small + 2` and `<= 30`.
- **Tests**: `ranking-committed-tails`, `schedule-committed-tails`, `auto-schedule-loader-query-count` e2e; `auto-schedule.service.test.ts` unit; `ranking-date-validation.test.ts` and `auto-schedule-apply-batch` updated for the new constructors.
