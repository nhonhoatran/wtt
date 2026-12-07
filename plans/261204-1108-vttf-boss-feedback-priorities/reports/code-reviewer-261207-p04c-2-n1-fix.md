# Re-review: 04c-2 N1 fix (f819d63)

Verdict: **READY** (one Low note, no blocker)

## Scope
- `apps/admin/src/pages/umpire/live-point-queue-storage.ts` (dropSent by clientKey)
- `apps/admin/src/pages/umpire/use-live-point-queue.ts:88` (caller)
- `apps/admin/src/pages/umpire/umpire-status-line.tsx` (aria-hidden removed)
- `apps/admin/test/live-point-queue-storage.test.mjs`

## Gate
- `pnpm --filter @kamito/admin test`: 337/337 pass
- `pnpm --filter @kamito/admin typecheck`: clean

## N1 fix
- Race that can prune in flight: `refresh(false)` (mount after reload, Reload button) skips the in-flight guard at `use-live-point-queue.ts:62`, so `adopt` -> `pruneApplied` can shrink the queue while a POST runs. Success path now drops by key: queue `[b, c]`, batch `[a, b]` -> `[c]`. Correct; new test covers it.
- Local undo of an unsent tail item during flight (`undo` remove-last, line 139) is also safe under key-based drop.
- Retry path keeps the pruned queue and resends from its head; items already applied were pruned, the rest are deduped server-side by clientKey. No loss, no duplicate.
- Resync/stop paths drop the whole queue by design; `queue.length` in the notice correctly counts unsent taps too.

## Remaining prefix assumption (Low)
`live-point-flush-plan.ts:63` + `use-live-point-queue.ts:93`: `planAfterError(failed, queueRef.current, batch.length)` still treats the first `batch.length` items of the (possibly pruned) queue as the batch.
- Scenario: batch `[a, b]` (no SET), read prunes `a`, umpire makes a SET `c` during flight -> queue `[b, c]`. Server answers 400 for `b`. `slice(0, 2)` sees `c` as a SET -> `trim keep 1`, notice "Tỷ số sửa bị từ chối ... Đã bỏ 1" names a SET that was never sent; loop resends `[b]`, gets 400 again -> resync drops all.
- Final state is the same as without the race (resync would drop `c` anyway); only a transient wrong notice plus one extra request. 422 `SCORE_INVALID` is only thrown for SET items (`live-point.service.ts:134`), and the batch's own SETs come before appended ones in the pruned queue, so a real refused SET is always found first. 400 for a client-built item is unlikely.
- Optional fix: pass the batch keys and search only `queue` items whose clientKey is in the batch, e.g. `const bad = queue.findIndex((i) => sentBatch.has(i.clientKey) && i.action === 'SET')`.

## N4 status line
The visible `<p>` has no live role, so removing `aria-hidden` causes no extra announcement; only the sr-only `role=status` span speaks (and only on warn). In browse mode a screen reader may read the warn text twice (p + span) — cosmetic, acceptable.

## Unresolved
None.
