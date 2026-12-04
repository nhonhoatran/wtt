# Phase 36c — Committed-write tails: ranking, scheduling, sessions (Group AC)

**Status: pending** · **Schema migration: no** · **Depends on:** 36a/36b runner conventions; serialize edits to `CommittedWriteModule` wiring.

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
