# Code review: P36a, content and media committed-write tails (commit dc5af19, branch w8/p36a)

Scope: `content-writes.service.ts`, `sponsor-order.service.ts`, `media.service.ts`, 2 unit kits, 2 new e2e specs, plan notes. About 340 changed lines.
Ran: `tsc --noEmit` clean, eslint on the changed paths clean. On `kamito_tt_w1p36a_test`: the new specs, the 2 unit tests and `queue-producers-redis-down-revert` passed (5 files, 35 tests). Regression specs `articles`, `cache-tags-coverage`, `catalog-media-refs`, `cms-resources`, `media-settings-and-queue` and `media-upload` passed (6 files, 34 tests).

## Verdict per focus area

- **Transaction boundaries.** Content, sponsor reorder and media update now build `data` from `tx`, write the audit in the same transaction, and leave tags to the runner's guarded tail. The article publish-queue calls after the runner go through `enqueueSafely`, which never throws. The only path left that can throw after commit is the media complete revert (I1).
- **Cache tags.** Every route keeps its tags. All article, video, sponsor and page writes use `content.write`. Contact status stays without tags (`none`). Reorder sends tags only when `changes.length > 0`. Media update keeps `media.update` with the banner slug read, which runs after commit on `this.prisma`. Matches `route-tag-coverage.ts:28-31,62,70-73,143-148`.
- **Warning codes.** Tail failures give `PUBLIC_REFRESH_DELAYED`. `ARTICLE_PUBLISHING_DELAYED` is merged ahead of the runner's warnings, the same order as before.
- **Media complete revert race.**
  - Concurrent complete: safe. The conditional `updateMany` AWAITING_UPLOAD to PROCESSING serializes the requests, so the loser gets 409. The revert's `status = PROCESSING` guard cannot catch another request's state, because only this request can be in PROCESSING while its enqueue is pending.
  - Worker already holding the job: only possible after a timeout where the add landed late. Both outcomes are left over from before this commit, and the new audit stays truthful in each:
    - The worker reaches READY first: the revert count is 0, so no revert audit is written, but the client still gets 503 (M4).
    - The revert lands while the worker is running: the worker's READY `updateMany` matches nothing. It still sets `final = true` and deletes the incoming object (`apps/worker/src/processors/media-image-processor.ts:91-100`). The asset is back to AWAITING_UPLOAD with no upload and orphaned variants, so a retry gets 409 `UPLOAD_MISSING` (M5).
- **New audit action `media.complete.revert`: acceptable.** Three-segment names already exist (`import.commit.request`, `match.schedule.release`). It is written only when a row actually reverted, in the same transaction as the revert. It needs an admin label (M1).
- **Idempotency.** A repeat complete returns 409 with no second audit. A repeated reorder is a no-op with no audit and no tags. A PATCH retry does not duplicate rows. Create stays non-idempotent, as before.
- **Specs.** The content spec and the media-update tests are real fault injection: a spy on the DI service or the Prisma delegate, with real Postgres and Redis behind it. The media complete outage tests do not cover the timeout path the spec asks for (I2).

## Critical

None.

## Important

**I1. A failed revert turns the 503 into a 500 and leaves the asset stuck in PROCESSING.** `apps/api/src/modules/media/media.service.ts:113-115`, `:121-126`
PROCESSING is already committed when `revertCompletion` runs. If that transaction throws, the raw Prisma error escapes as a 500. Writing the audit in the same transaction adds a second way for the revert to fail. Before this commit the revert was a single `updateMany`. The asset then stays in PROCESSING with no job until the cleanup sweep fails it and deletes the upload.
Fix: never let the revert replace the 503. Optionally fall back to a plain status revert when the audited revert fails:
```ts
} catch {
  await this.revertCompletion(actorId, id).catch((err) =>
    this.logger.error({ msg: 'media complete revert failed', mediaId: id, err: safeErrorSummary(err) }));
  throw new ServiceUnavailableException({ code: 'QUEUE_UNAVAILABLE', ... });
}
```
Add a test: make `AuditService.record` reject once on the revert, then expect 503, not 500.

**I2. The timeout path of media complete is not tested. The "slow rejection" test replaces the producer and duplicates an existing spec.** `apps/api/test/media-import-committed-tails.e2e-spec.ts:114-128`, `:130-142`
- The `slowDead` stub swaps out the whole `MediaQueue` and rejects after 200 ms. That is below `PRODUCER_ENQUEUE_TIMEOUT_MS` (2 s), so `withTimeout`, `remove`+`add` and the late-landing job are never exercised. Spec requirement 6 says a fast rejection alone does not prove rollback, and this stub is still effectively a fast rejection.
- The Redis-down test at `:130` repeats `queue-producers-redis-down-revert.e2e-spec.ts:71` almost line for line.

Fix: keep the real `MediaQueue` and hang only its BullMQ client, for example `vi.spyOn(mediaQueue['queue'], 'add').mockReturnValue(new Promise(() => {}))`. Then assert a 503 in under 3 s, status AWAITING_UPLOAD, and the `media.complete` + `media.complete.revert` audits. Move the revert-audit assertion into the existing redis-down spec and drop the duplicate test.

## Minor

- **M1.** `apps/admin/src/resources/audit-logs/audit-log-labels.ts:73`: add `'media.complete.revert': 'Hoàn tác hoàn tất tải ảnh (hàng đợi lỗi)'`. Without it the audit list shows the raw code, and the action filter cannot select it.
- **M2.** `docs/architecture-data-and-media.md:151` still says the `media.complete` audit is written after the enqueue, and does not mention the revert audit. Update it in the docs pass.
- **M3.** Two test names overstate what the tests check.
  - `content-committed-tails.e2e-spec.ts:51` says "tag builder fails", but the builder succeeds and `enqueue` then throws. Rename it, or delete it because it repeats the test at `:34`. Content tags are static, and the real builder-failure case is covered by the media test at `:78`.
  - `media-import-committed-tails.e2e-spec.ts:105` says "neither re-queues" but never checks the queue. Assert on `media-${id}` through a probe `Queue`, or drop the claim. That test also leaves a real job in the shared test prefix; remove it in `afterAll`.
- **M4.** `media.service.ts:121-126`: when `reverted.count === 0`, the worker or the sweeper has already moved the row, so the job did run. Returning 503 tells the admin the upload failed when it is READY. Optionally re-read the row and return its view when the status is READY.
- **M5 (out of scope, worker).** `media-image-processor.ts:91-100`: check the READY `updateMany` count. When it is 0, delete the written variants and keep the incoming object, so a reverted complete can be retried without uploading again.
- **M6 (out of scope, follow-up).** `apps/api/src/modules/imports/imports.service.ts:115,133`: the same flaw this commit fixed for media is still in imports. The `import.commit.request` and `import.revalidate` audits are written outside the status-move transaction, after commit and before the enqueue. An audit failure returns a 500 and leaves the job in COMMITTING or VALIDATING with no job queued. Fold each audit into its `updateMany` transaction, as `complete` now does. Track it in 36b/36c or a later phase.
- **M7.** `media.service.ts:120`: the docstring says "this request's PROCESSING state", but the guard checks status only. Reword it, for example "while the row is still PROCESSING".
- **M8.** `media.service.ts:137-139`: media update reads the before-image without a row lock, so under concurrent edits the audit `before` can be stale. This predates the commit. Optionally add `SELECT ... FOR UPDATE` as in content `commit()`.

## Positive

- The `media.complete` audit now commits with the status move. Before, it ran after the enqueue and could return a 500 for a job that was already queued.
- Reorder sends no tags or warnings for a no-op, and a test proves it with `toEqual({ data: { changedIds: [] } })`.
- The unit kits build a real `CommittedWriteRunner` over the mocked Prisma, so the tail order is the production order.
- The audit-failure rollback test proves that no refresh is queued for an uncommitted write.

## Unresolved questions

1. Should M6 (imports audit outside the transaction) be added to the scope of 36b/36c, or tracked separately?

**Status:** DONE_WITH_CONCERNS
**Verdict:** land after fixes. I1 is a two-line fix. I2 is a test-only change. M1 is a one-line label, best landed with I1.
