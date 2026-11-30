# Phase 06 — Queue producers and ranking dedupe (Group B)

**Status: completed (25aac7f)** · test fix 4d876a6 (group B gate) · reports: `code-reviewer-261130-p06-queue-producers.md`, `tester-261130-group-b-gate.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-06-queue-producers-and-ranking-dedupe.md`
Blocked by: Group A done (P03 rewires the worker's start functions). Parallel with: P04, P05.
<!-- Updated: Validation Session 1 - skipIfClean stays opt-in; worker-side revalidate producers left for W8 (lead) -->

## Related Code Files (file ownership, this phase only)
- **Create:** `apps/api/src/modules/queue/producer-queue.ts`, `apps/api/test/{queue-producers-fail-fast,ranking-recompute-dedupe}.e2e-spec.ts`
- **Modify (API producers):**
  - `apps/api/src/modules/imports/import-queue.ts`, `apps/api/src/modules/media/media-queue.ts`
  - `apps/api/src/modules/revalidation/revalidation-enqueue.service.ts`, `apps/api/src/modules/ranking-jobs/ranking-enqueue.service.ts`
  - `apps/api/src/modules/content/publishing-enqueue.service.ts`, `apps/api/src/modules/public-auth/public-mail-enqueue.service.ts`, `apps/api/src/modules/account-notices/account-notice-enqueue.service.ts`
  - `apps/api/src/modules/queue/bull-board-mount.ts`, `apps/api/src/modules/health/readiness-checks.service.ts`
- **Modify (ranking):** `packages/shared/src/{ranking-job-options.ts,ranking-job-options.test.ts}`, `apps/worker/src/processors/ranking-recompute-processor.ts`, `apps/worker/src/ranking-worker.ts`, `apps/api/test/support/ranking-test-kit.ts` (outcome type, line 21), `apps/api/test/ranking-recompute-race.e2e-spec.ts` (burst case)
- **Delete:** the local `withTimeout` copies inside `ranking-enqueue.service.ts:95-101` and `readiness-checks.service.ts:18-28` (code only, no file).
- **Must not touch:** `apps/worker/src/main.ts` (P03 in A, P12 in D); the worker's own revalidate producers (`import-worker.ts:23`, `publishing-worker.ts:18`; out of scope); `packages/shared/src/public-api.ts` (P04); `auth/**`; `docs/**`.

## Context Links
- Audit B-F6, B-F8.
- **Producers (8 `new Queue(` in the API, all verified):**
  - `import-queue.ts:22` and `media-queue.ts:22`: ioredis defaults, no listener.
  - Fail-fast + listener: `revalidation-enqueue.service.ts:16-20`, `ranking-enqueue.service.ts:33-37`, `publishing-enqueue.service.ts:17-18`, `public-mail-enqueue.service.ts:25-26`, `account-notice-enqueue.service.ts:25-26`.
  - `bull-board-mount.ts:49-51`: defaults, no listener.
- Revert paths: `imports.service.ts:139-145`, `media.service.ts:109-114`. Processors re-check state: `import-validate-processor.ts:40`, `media-image-processor.ts:68`.
- Unit tests that build services with a fake env and swap the private `queue`: `ranking-enqueue.service.test.ts:22-24`, `revalidation-enqueue.service.test.ts:16`, `publishing-enqueue.service.test.ts` (`vi.mock('bullmq')`), `ranking-recompute-race.e2e-spec.ts:71`.
- Ranking:
  - `ranking-job-options.ts:33-38` (random job id per enqueue);
  - `ranking-recompute-processor.ts:15-40` (exits only at `:24` / `:28`, i.e. a missing sub-event; the mark is read at `:22-25`);
  - `ranking-worker.ts:21-24,37-40`; `ranking-dirty-sweep-processor.ts:27`.
- Producers mark dirty before enqueueing (verified): match-write-runner, draw-publish, draw-post-publish, entries ×3, events, group-admin, player-merge, ranking-recompute-request (`:29`), ranking-lists (`findDirtySubEventIds`), ranking-rules-save (`:60`), sub-events.
- **BullMQ 6.5.1** (version and `types/deduplication-options.d.ts` printed via node; Lua `includes/storeDeduplicatedNextJob.lua`, `requeueDeduplicatedJob.lua` present): `deduplication: { id, ttl?, extend?, replace?, keepLastIfActive? }`.

## Overview
Priority P1. Status: completed. Effort: S-M (~0.5-1 d).
- One producer factory: fail-fast connection and a pino-backed error listener (Nest `Logger` → nestjs-pino).
- One `addWithTimeout` used by all 8 API producers.
- Ranking recompute: coalesced per sub-event, and skipped when the dirty mark is already clear.

## Key Insights
- **Import and media can hang:** during a Redis outage their `add()` hangs (the audit computed ~4 min) before the revert runs. With the factory it fails in ≤ 2 s → 503 `QUEUE_UNAVAILABLE`.
- **A late add after the timeout is harmless:** `withTimeout` does not cancel, but the processors skip rows that were reverted.
- **Keep constructor signatures** `(env)` / `(env, prisma, limiter)` and the private `queue` field name: the unit tests rely on both. Each service builds its own `new Logger(Class.name)`.
- **The early return must be opt-in.** About 10 ranking e2e specs call `recomputeSubEvent` straight after editing results through prisma with no dirty mark (e.g. `ranking-recompute.e2e-spec.ts:93-104`). An unconditional early return would break them.
  - So: `recomputeSubEvent(deps, id, { skipIfClean: true })`, passed only by the queue handler in `ranking-worker.ts`.
  - It is safe there because every enqueue path marks dirty first, and the sweep only enqueues dirty rows.
- **Dedupe mode: `keepLastIfActive`**, chosen over the audit's debounce (`ttl + extend + replace` needs a job `delay` and can starve under steady confirms).
  - With it there is at most 1 waiting + 1 active job per sub-event.
  - An enqueue while a run is active becomes exactly one follow-up run, which keeps the "change committed during the run" case.
  - An enqueue while a job is waiting is dropped. That is safe, because the job reads the DB when it runs.
  - The job id stays random (the existing test asserts it).
- **One test encodes the old behaviour:** the burst test (`ranking-recompute-race.e2e-spec.ts:59-68`) expects 5 runs; it becomes 1 or 2.
- **readiness detail text:** `detail` changes from 'timeout' to 'timed out after 3000 ms'; no test asserts it.
- Snapshot builds keep sharing the ranking queue (YAGNI; noted as a follow-up).

## Requirements
Functional
- **Factory:** all 8 producers (bull-board: 1 per queue) are created by `createProducerQueue` → `{ url, enableOfflineQueue: false, maxRetriesPerRequest: 1 }`, plus an `error` listener logging `{ queue, err: safeErrorSummary }` at warn.
- **Timeouts:** every add / remove / getJob goes through `addWithTimeout` or `withTimeout` from `@kamito/shared`, with 2 s by default (shared constants `REVALIDATE_ENQUEUE_TIMEOUT_MS` / `PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS` kept where they exist).
- **Ranking dedupe:** `rankingRecomputeJob(id).opts.deduplication = { id: \`rank-se-${id}\`, keepLastIfActive: true }`.
- **Clean skip:** a queue-driven recompute whose `rankingDirtyAt` is null returns `'clean'` without loading or writing.
Non-functional: no behaviour change while Redis is up; files < 200 lines; no new dependency.

## Architecture
```ts
// apps/api/src/modules/queue/producer-queue.ts
export const PRODUCER_ENQUEUE_TIMEOUT_MS = 2_000;
export function createProducerQueue<D = unknown>(name: string, env: Pick<ApiEnv, 'REDIS_URL' | 'QUEUE_PREFIX'>, logger: Logger): Queue<D> {
  const queue = new Queue<D>(name, { connection: { url: env.REDIS_URL, enableOfflineQueue: false, maxRetriesPerRequest: 1 }, prefix: env.QUEUE_PREFIX });
  queue.on('error', (error) => logger.warn({ msg: 'queue connection error', queue: name, err: safeErrorSummary(error) }));
  return queue;
}
export const addWithTimeout = <D>(queue: Queue<D>, job: { name: string; data: D; opts?: JobsOptions }, ms = PRODUCER_ENQUEUE_TIMEOUT_MS) =>
  withTimeout(queue.add(job.name as never, job.data as never, job.opts), ms);
// packages/shared ranking-job-options.ts: opts gains `deduplication?: { id: string; keepLastIfActive: true }` (recompute only)
// worker processor:
export type RecomputeOutcome = 'recomputed' | 'missing' | 'clean';
export async function recomputeSubEvent(deps, subEventId, opts: { skipIfClean?: boolean } = {}) // after the mark read (:24-25): if (!startedDirtyAt && opts.skipIfClean) return 'clean';
```
| # | Producer | Change |
|---|---|---|
| 1 | ImportQueue | factory + `addWithTimeout` in both enqueue methods |
| 2 | MediaQueue | factory; `remove` + `add` inside one `withTimeout(…, PRODUCER_ENQUEUE_TIMEOUT_MS)` |
| 3 | RevalidationEnqueueService | factory; keeps `REVALIDATE_ENQUEUE_TIMEOUT_MS` (shared with the worker) |
| 4 | RankingEnqueueService | factory + shared `withTimeout`; local copy deleted |
| 5 | PublishingEnqueueService | factory; local `ENQUEUE_TIMEOUT_MS` → `PRODUCER_ENQUEUE_TIMEOUT_MS` |
| 6 | PublicMailEnqueueService | factory; keeps `PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS` |
| 7 | AccountNoticeEnqueueService | factory; keeps `PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS` |
| 8 | BullBoardQueues | factory per queue with the module `Logger('BullBoard')` |
| + | ReadinessChecksService | shared `withTimeout(work, CHECK_TIMEOUT_MS)` |

Data flow (ranking): commit marks dirty → `enqueueRecompute` → BullMQ dedupe (waiting → dropped; active → one follow-up) → worker runs → mark null → `'clean'`; otherwise recompute + compare-and-clear (unchanged).

## Implementation Steps
1. `producer-queue.ts` as sketched.
2. Migrate producers 1-8 and readiness per the table, keeping constructor signatures and `queue` field names.
3. `ranking-job-options.ts`: the `deduplication` option and its type; add a test case.
4. Processor: `opts.skipIfClean` and `'clean'`. `ranking-worker.ts` passes `{ skipIfClean: true }` to the recompute job (`:39`). `ranking-test-kit.ts:21` type adds `'clean'` and the optional third argument.
5. Change the burst test (step 6 of Tests). Write the two new specs. Run all of them on HEAD first and record which fail.

## Tests (F = must fail on HEAD)
**API e2e `apps/api/test/queue-producers-fail-fast.e2e-spec.ts`** (real Redis 6380):
1. **F** Every producer queue from `kit.app` (7 services + `BullBoardQueues.queues`): `opts.connection` has `enableOfflineQueue: false` and `maxRetriesPerRequest: 1`, and `listenerCount('error') ≥ 1`. HEAD: import, media and bull-board fail.
2. **F** `new ImportQueue({ REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test' } as never).enqueueValidate(id, 1)` rejects in < 3 s (HEAD hangs → 10 s test timeout). The same for `MediaQueue.enqueueProcessing`.
3. **F** `createProducerQueue` on a dead port: the passed logger capture receives a warn, and `addWithTimeout` rejects in < 3 s. Against live Redis it resolves and the job carries the given opts (prefix `kamito-tt:test`, job removed after).

**API e2e `apps/api/test/ranking-recompute-dedupe.e2e-spec.ts`** (real Postgres world via `createRankingWorld`; real Redis queue on an owned prefix `kamito-tt:test:p06-<uuid>`, obliterated in `afterAll`):
4. **F** Clean mark + `skipIfClean` → `'clean'`, ledger untouched (HEAD → `'recomputed'`). With a dirty mark (`markDirtySql`) → `'recomputed'` and the mark is cleared.
5. **F** 5 × `add(rankingRecomputeJob(id))` with no worker → 1 waiting job (HEAD 5). With a worker whose processor waits on a gate: job A active, then add B and C, then release → exactly 2 runs (HEAD 3).

**Regression and changed tests:**
6. `ranking-recompute-race.e2e-spec.ts` burst case: wait until `doneFor(w).length ≥ 1` and the queue is drained. Assert ≤ 2 runs, no failures, 2 ledger rows, winner `[entryIds[1]]`. The other 2 cases are unchanged.
7. Unit `ranking-job-options.test.ts`: **F** dedupe option `{ id: 'rank-se-se-1', keepLastIfActive: true }`; job ids still unique.
8. Unchanged suites: ranking-admin-jobs, ranking-triggers, ranking-flow, ranking-dirty-mark, imports, media-settings-and-queue, publishing, bull-board-access, admin-player-claims, public-auth-flow, health, plus unit tests for ranking-enqueue, revalidation-enqueue and publishing-enqueue.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm --filter @kamito/shared exec vitest run src/ranking-job-options.test.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker lint
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/ranking-jobs src/modules/revalidation src/modules/content test/queue-producers-fail-fast.e2e-spec.ts test/ranking-recompute-dedupe.e2e-spec.ts test/ranking-recompute-race.e2e-spec.ts test/ranking-admin-jobs.e2e-spec.ts test/ranking-triggers.e2e-spec.ts test/ranking-dirty-mark.e2e-spec.ts test/imports.e2e-spec.ts test/media-settings-and-queue.e2e-spec.ts test/publishing.e2e-spec.ts test/bull-board-access.e2e-spec.ts test/admin-player-claims.e2e-spec.ts test/health.e2e-spec.ts
grep -rn "function withTimeout" apps/api/src   # expect no match
```
- Stop the dev worker during API e2e (it would consume the ranking and import jobs).
- P04 also rebuilds `@kamito/shared`: run the two builds one after the other, never at the same time.

## Todo List
- [x] F tests fail on HEAD — implementer ran on HEAD source: ranking-job-options dedupe case, fail-fast #1/#2, dedupe clean-skip/5-adds/active-run, race burst all failed; redis-down-revert e2e timed out on HEAD (lead, from implementer hand-back)
- [x] Factory + 8 producers + readiness
- [x] Dedupe option + opt-in clean skip
- [x] Burst test updated; all suites green (group B failed on burst test; fixed in 4d876a6, re-gated)

Sync note: reviewer I-items (dedupe drops enqueue during retry backoff; late changes rely on 10-min sweep) are non-blocking; candidates for W8, not yet in the plan.md row.

## Success Criteria
- With Redis unreachable, import / media enqueue fails in < 3 s with 503 `QUEUE_UNAVAILABLE` and the status is reverted.
- No `console.error` from BullMQ queues: every queue has a pino-backed listener.
- A burst of K confirms on one sub-event causes ≤ 2 recompute runs; a clean mark costs no recompute.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Dedupe drops a needed recompute | L×H | Waiting jobs read fresh data; active → one follow-up; dirty mark + 10-min sweep stay as the net |
| `keepLastIfActive` semantics differ from the types' doc | L×M | Test 5 proves it on real Redis 6.5.1 behaviour |
| Fail-fast import / media enqueue during a Redis blip | M×L | 503 + revert, the user retries; matches the other 6 producers today |
| Bull-board fails fast while Redis is down | M×L | Intended: the dashboard shows errors instead of hanging |
| A test relying on the old N-runs behaviour | L×L | Only the burst test found; changed deliberately |

## Security Considerations
Payloads unchanged (ids only); listeners log `safeErrorSummary` only (no URLs with credentials).

## Next Steps
- Docs (docs-manager after Group B): code-standards constants table (producer timeout, dedupe) and worker/queue notes (dedupe, `'clean'` outcome).
- Optional follow-up: a separate queue for snapshot builds.
- Rollback: revert. The dedupe option is ignored by old workers; jobs stay compatible.

## Unresolved questions
1. Should worker-side producers (the import and publishing revalidate queues on the shared `maxRetriesPerRequest: null` connection) also get the factory? Out of scope; candidate for W8.
