# Code review: P36c ranking/scheduling/session committed-write tails

Commit 9eb3d2b on w8/p36c (parent dc5af19). 20 files, +471/-98. Review only.
Re-ran on kamito_tt_w1p36c_test: ranking-committed-tails, schedule-committed-tails, auto-schedule-apply-race, auto-schedule-apply-batch, auto-schedule.service.test, ranking-date-validation.test: 6 files / 39 tests pass.

## Critical
None.

## Important

**I1. A list PATCH now locks and re-dirties every dirty sub-event of the list, even for a rename.** Files: `ranking-lists.service.ts:84-87`, `catalog-crud.ts:99`.
`rankingTargets` returns `findDirtySubEventIds(tx, list)`, and the runner passes that to `markRankingDirty` (`SELECT … FOR UPDATE` on each SubEvent, one by one, then the GREATEST bump). The old code only enqueued these ids. It never locked or bumped them. Results confirmed on match day mark sub-events dirty all the time, so this set is rarely empty when it matters. Effects:
- Lock contention. A cosmetic edit to a list now queues behind SubEvent locks held by auto-schedule, manual schedule, result entry and draw writers (auto-schedule can hold them up to 30 s). The catalog runner call uses the default 5 s Prisma timeout, so the PATCH can fail with P2028 and return 503 DB_BUSY. While it waits or runs, it also blocks those match-day writers.
- Lock order. When `validityDays` or `groupStageByRank` changes, `prepare` (`:68`) has already locked set A (assigned sub-events) in id order. The runner then locks set B, which is A plus dirty sub-events reachable through AUTO points on this list. Any id in B\A that is lower than max(A) is taken out of order, which breaks the ascending-SubEvent rule in `ranking-dirty-marker.ts` and can deadlock against rules save or result confirm. Postgres resolves it as a 409 retry, but it is a new failure mode.
- Extra recomputes. A worker job running when the PATCH lands sees its `startedDirtyAt` superseded, so it does not clear the mark. The `keepLastIfActive` follow-up job then does a full recompute that `skipIfClean` would otherwise have skipped. Before, the follow-up found the sub-event clean.
- Monotonicity and dedupe still hold, so no data is wrong. The problem is contention and wasted work.

Fix (minimal): pass `before` to the hook (`rankingTargets(tx, before, after)`). Return the assigned sub-event ids only when `validityDays` or `groupStageByRank` changed, and `[]` otherwise. Remove the `markRankingDirty` call from `prepare` and keep only the `kindChanged` guard and its `assigned` read there. The runner then does one sorted mark and the enqueue. Already-dirty sub-events that were never queued are still covered by their own writers' enqueues and by `sweepDirtySubEvents`. Add an e2e check: with a sub-event already dirty, a rename leaves `rankingDirtyAt` unchanged and enqueues nothing.

**I2. A test title claims more than the test checks.** `ranking-committed-tails.e2e-spec.ts:92`, "queues exactly the sub-events it dirtied; a rename that dirties nothing queues nothing". The test only passes because `resetDirty()` clears the mark before the rename. With a sub-event already dirty, the current code would re-mark and queue it. Fix together with I1, or rename the test to describe what the code actually does.

## Minor

- **M1. The auto-schedule local catch is redundant and loses log detail.** `auto-schedule.service.ts:54-57`. `mapDbError` already maps P2034, 40001, 40P01 and "deadlock detected" to 409 CONCURRENT_UPDATE_RETRY and logs `prismaCode`/`sqlState`. Turning these into a `ConflictException` locally means auto-schedule deadlocks are never logged with their SQLSTATE. The classifier is correct: STALE (a `ConflictException` with no `code`/`meta`) is never matched, other errors are rethrown, and the post-commit tail cannot reach the catch because the runner guards it. Either add `logger.warn({ sqlState: sqlStateOf(error) })` before rethrowing, or drop the local catch and keep only the scheduling-specific message.
- **M2. The admin modal still treats both 409 codes the same.** `auto-schedule-modal.tsx:43` clears the proposal on any 409, so CONCURRENT_UPDATE_RETRY ("retry the same request") still forces the operator to preview again. This is safe, but the new distinction has no visible effect for the user. Raise it with 35a (admin error mapping is out of scope here). The report's wording "does not branch on either code" is accurate.
- **M3. Dead module imports.** `RankingListsModule` and `RankingRulesModule` still import `RankingJobsModule`, but none of their providers inject `RankingEnqueueService` any more. Remove both imports, since the runner module is global.
- **M4. Longer lock hold in manual schedule.** `scheduling.service.ts:541-545`: `forEvent` (every scheduled match of the event, with rosters) and `resolveMatchPeople` now run while SubEvent, Session and Match locks are held. The spec required this to remove the 500 risk. On large events, expect some extra lock time; measure it during match-day rehearsal. Reading `settings.get` from the pool inside the transaction is an existing pattern (`apply` already does it at `:117`).
- **M5. Tests depend on each other's state.** `schedule-committed-tails.e2e-spec.ts:57` (swap) depends on the placements made by tests 1 and 2. Running it alone with `-t` fails. Acceptable, but add a comment.
- **M6. The runner contract docs don't mention the new hook.** `docs/code-standards.md` §"Ghi sau commit" does not cover the `rankingTargets` hook, or the fact that `rankingSubEventIds` are re-marked (not just enqueued). The report already defers this to docs-manager; make sure the I1 outcome is what gets documented.

## Focus answers
1. **P08.** Fingerprint v4, lock order (`lockScheduleScope` before the load), and the load/compare/UPDATE/`recordMany` body are byte-identical. Only the return shape and the catch changed. STALE still covers a fingerprint mismatch, loader 404/422 and an update-count mismatch (`writeAssignments`). The classifier swallows nothing; see M1.
2. **No post-commit 500s.** All 7 services return `committed.run(...)` directly. Every read after commit is inside a `tags` closure, which the runner's `guarded` wraps. The try/catch in sessions and auto-schedule only wraps transaction errors. Route tag sets in `route-tag-coverage.ts` are unchanged (ranking-lists PATCH, rules matrix, publish, recompute none, schedule, sessions, auto-schedule apply).
3. **Ranking.** Recompute idempotency and dedupe are preserved (burst test: 8x202, one queued job, monotonic mark, 9 audits). The list PATCH re-mark is a behaviour risk, not harmless; see I1.
4. **catalog-crud hook.** Safe for other catalogs: it defaults to `[]` and the runner skips marking when the list is empty. It is only wired into `updateRefreshed`, which is fine because create and delete of a ranking list cannot dirty anything. It needs `before`; see I1.
5. **Modules.** The controller file is untouched, so decorators, routes and permissions are unchanged. `RankingRecomputeModule` imports `RankingJobsModule` for `RankingEnqueueService`, and gets the runner and AuditService globally. The app boots and the e2e specs resolve every provider. The two dead imports are covered in M3.
6. **Tests.** Spying on `forEvent` is good fault injection: it delegates to the real implementation when a transaction client is passed and fails only on the old after-commit path, so it proves the seam. The `enqueueRecompute` reject/resolve spies match the P07 precedent. Postgres and Redis are real. Gaps: I2, and snapshot publish has no warning test of its own (it is covered by the runner contract and existing publish specs).
7. **Warning order.** Every admin consumer goes through `showWarnings`, which uses `forEach` (`write-warnings.ts:19-21`), and no test asserts the rules-save order (`toContain`). Order does not matter.

**Status:** DONE_WITH_CONCERNS
**Verdict:** land after fixes. Fix I1 and I2 first: a small change to the hook signature plus one test. M1–M6 can be follow-ups.

## Lead follow-up (fix round, commit on w8/p36c after 9eb3d2b)
- I1: hook is `rankingTargets(tx, before, after)`; ranking-lists returns assigned sub-event ids (id order) only when validityDays/groupStageByRank changed, else `[]`; `markRankingDirty` removed from `prepare` (kind guard only).
- I2: split into two tests; new one has an already-dirty sub-event, a rename leaves the mark byte-identical and queues nothing (fails on 9eb3d2b: re-marked and queued).
- M1: local catch dropped (with `auto-schedule-conflict.ts` + test); DB conflicts reach the global filter, which logs SQLSTATE and answers CONCURRENT_UPDATE_RETRY. Unit test asserts the service rethrows unchanged and `mapDbError` maps each form.
- M3: RankingJobsModule imports removed from RankingListsModule and RankingRulesModule.
- M5: swap test now places its own matches (singles[2], [3]).
- M6: docs/code-standards.md runner section updated (hook, re-mark semantics, 36a+36c services moved; remaining hand-rolled list narrowed).
- M2: 35a. M4: recorded in the phase file as a rehearsal measurement.
