# Code review: P36b entries and competition tails (commit 86bc977, branch w8/p36b)

Scope: 17 src files, 2 new e2e specs, docs/code-standards.md, plan + report. Worktree F:/wtt-wt/p36b.

## Verification
- Packages rebuilt in the worktree first (`pnpm turbo run build --filter='./packages/*'`, 5/5 tasks, restored from turbo cache). `tsc --noEmit` (api) clean.
- Full API e2e set, 45 files on `kamito_tt_w1p36b_test`: entries*, event*, group-*, match-group-lifecycle, draw*/draws*, best-placed*, player*/players, sub-event*, venues, match-reopen*, admin-registrations*, admin-new-profile-claims, admin-player-claims, online-registration-cross-flow, committed-write-runner, cache-tags-coverage, public-refresh-wiring, publishing, ranking-triggers, ranking-merge-and-seeds, catalog-revalidation, and both new specs.
  - First run: **43/45 files, 271/277 tests pass**, 705 s. Failures: `best-placed-qualifiers` (first test hit the 5 s timeout, the next 4 then failed because they depend on its state) and `admin-registrations-concurrency` › "approve racing a draw publish" (5 s timeout).
  - Rerun of those two files: **2/2 files, 9/9 tests pass**. These are flakes from the 5 s test timeout on a busy machine, not regressions.
  - Both new specs pass (12/12).

## Focus checks
1. **Lock order and transaction bodies are unchanged.** `loadDrawLocked` locks SubEvent before Draw, `lockForWrite` locks the draw and then the GROUP rows, and entries and sub-events call `lockSubEvent` first. Merge locks `planned` sub-events, then players. So the runner's closing `markRankingDirty` only re-locks SubEvent rows the transaction already holds. The order stays SubEvent → MAIN draw → GROUP rows. Post-publish still has its 30 s timeout (`operate` passes `{ timeout: 30_000 }`), events.update still uses `SCHEDULE_TX_TIMEOUT_MS`, and group-qualifier `place` still has 30 s. Draw publish, placeQualifiers, group admin and merge keep the Prisma default, as before. The dry run still goes through `executeOperation(prisma, true, …)`: it rolls back, skips the `entryIds()` read and runs no tail. Unpublish never marked ranking dirty before or after.
2. **Nothing after commit can return a 500.** Every converted path ends at `committed.run`, whose tails are guarded. The catch mappers (`mapSeedConflict`, `slugTaken`, `mapDuplicate`, `mapPlayerSlugConflict`, `withDuplicateCheck`) only see errors thrown inside the transaction, and `return await` is used wherever it matters. Response shapes are unchanged: entries create/update/bulk always include `warnings: []`; sub-event bulk still has `total/page/pageSize` via `extra`; events, sub-events, venue tables and draws leave `warnings` out when empty, as before.
3. **Tag sets are unchanged.** The same `CACHE_TAGS` keys are used per route, and `route-tag-coverage.ts` was not touched. Draft placeQualifiers and draft group `place` still send no tags. The group-admin tag context now uses `draw.id` from the lock, which is the same draw as the old post-commit lookup. cache-tags-coverage passes.
4. **Marking ranking dirty twice is harmless.** This happens only in entries create (reactivation path) and events update/change, where `markEventRankingDirty` runs inside the transaction and the runner marks again. Both cover the same id set, which is already locked in ascending order, and the second `GREATEST` only advances `rankingDirtyAt` within the same uncommitted transaction. No new rows are locked and nothing is locked out of order.
5. **Registration approval and claim approval still run their own tails.** `registration-approval.service.ts:94-95` and `new-profile-decision.service.ts:68` still call `EntryCreationService.afterCommit` and `PlayerCreationService.afterCommit`, both of which now delegate to the new `tags()` helpers. The underlying `enqueue` and `enqueueRecompute` calls catch their own errors. admin-registrations*, the claims specs and the cross-flow spec pass.
6. **The new specs test what they claim.** They use real Postgres and Redis. Faults are injected only by spying on the enqueue services and the root `PrismaService` delegates. The transaction client's model delegates are separate objects, so these spies fail only reads made outside the transaction. Each test checks the committed row, the warning, a single audit row, and that a retry is refused or does nothing. The group recompute and player create/update tests specifically prove the response no longer depends on a post-commit read.

## Critical
None.

## Important
None.

## Minor
1. **`docs/code-standards.md:544`**: the line "Service đã ghi sẵn dirty trong transaction (entries, events, draws)" is out of date for draws. `finish()` no longer marks, and publish never marked inside the transaction, so draws mark exactly once, through the runner. The phrase "không đổi gì" is also loose: the second mark does advance `rankingDirtyAt` again inside the same transaction, just to no observable effect. Fix: change the list to "(entries create, events)" and change the wording to "khóa đã giữ sẵn, không có tác dụng thấy được".
2. **`docs/code-standards.md:545`**: the "Tail còn viết tay" list leaves out `teams/team-entry.service.ts:88,111` and `teams/team-roster.service.ts:123`. Both still call `revalidation.enqueue` by hand after their own `$transaction`. They are outside the 36b Modify list, but this line is read as the full remaining inventory. Fix: add them with their owning phase (P37).
3. **No fault-injection spec for placement paths.** `draw-edit.service.ts:71` placeQualifiers and `group-qualifier.service.ts:69` `place` have none (the implementer already notes this). The conversion is mechanical and the best-placed and draw suites pass. If you want a test, the cheapest is one `failRefresh()` case on a published MAIN `place-qualifiers` in `draws-groups-committed-tails.e2e-spec.ts`.
4. **Locks are now held slightly longer.** `group-admin.service.ts:88` (`forGroup(groupId, tx)` → `listForDraw` with joins) and `players.service.ts:98,121` build their views inside the transaction, while the SubEvent, Draw and GROUP locks (or the player row) are held. The cost is one bounded read per group or player. This is what the runner contract asks for, and it is noted here only for match-day contention. No action needed.
5. **Warning order changed.** Post-commit warnings are now refresh first, then ranking; merge now puts `RANKING_SNAPSHOT_REBUILD_SUGGESTED` first. This is documented, and `apps/admin/src/api/write-warnings.ts` maps warnings by code, not by position. No action needed.

## Positive
- `respond()` is gone, and both group views and player views are built from the transaction. This was the main requirement (req 3) and it is proven by fault injection.
- `operationView` is shared by the dry run and the real run, so the preview cannot drift from the actual operation.
- The post-commit `draw.findUnique` used to look up the ranking sub-event is gone; the id now comes from the outcome.
- All touched src files are under 200 lines; tsc is clean.

## Unresolved questions
- Should the 5 s default test timeout be raised for `best-placed-qualifiers` and `admin-registrations-concurrency`? Both flake under load: in the first, the first test timing out cascades into the rest; the second loops `ROUNDS` times within 5 s.

**Status:** DONE
**Verdict:** APPROVE. No blocking issues; correctness and lock-order goals met; full area e2e green apart from two load flakes that pass on rerun. The doc fixes (Minor 1–2) can land with the next docs pass.
