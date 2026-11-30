# Code review — P06 Queue producers and ranking dedupe

Worktree `F:\wtt-wt\p06` (branch `w1/p06-queue-producers`, base `a14d4e4`), uncommitted. Reviewer was read-only on source.
Env: `test-results/261130-w1-p06/test.env` → `kamito_tt_w1p06_test`, Redis `localhost:6380/6`, prefix `kamito-tt:test`.

**Score: 8.5/10. Nothing blocks the commit.**

## Scope
- 15 modified files + 3 new files (`producer-queue.ts`, 2 e2e specs). About 100 lines added and 87 removed, plus 210 lines of new tests.
- All files are under 200 lines (largest: `ranking-test-kit.ts`, 195).
- `grep "function withTimeout" apps/api/src` → no match.
- The only `new Queue(` left in API `src` is the factory.
- Every API `add`/`remove`/`getJob`/`getJobState` goes through `withTimeout`/`addWithTimeout`.

## Verification run (this review)
| Check | Result |
|---|---|
| api + worker typecheck, api + worker lint | clean |
| shared `ranking-job-options.test.ts`, `with-timeout.test.ts` | 5/5 |
| Spec check list (25 files: unit ranking-jobs/revalidation/content + 12 e2e incl. the 2 new) | 25 files, 128 tests passed |
| `ranking-dirty-mark` + `ranking-recompute-dedupe` + `ranking-recompute-race`, run twice | 10/10 both runs |
| Full worker suite on p06 (with env) | 15 files, 95 tests passed |
| Reconnect probe (scratch, TCP proxy in front of Redis 6380; factory opts vs defaults) | see below |

The reconnect probe used a real BullMQ 6.5.1 / ioredis 6.0.0 Queue with a TCP proxy in front of Redis that it could kill and restart:

| Scenario | Fail-fast opts | ioredis defaults |
|---|---|---|
| Redis down since construction, `add()` | pending > 10 s | pending > 10 s |
| Redis comes up, `add()` | OK 1 ms | OK 3 ms |
| Blip after ready, `add()` | **rejects in 1 ms** ("Stream isn't writeable…") | pending > 10 s |
| Redis back, `add()` | OK 3 ms (recovered) | OK, but took 4.5 s |

What the probe shows:
- **After a blip, producers recover.** BullMQ's own `retryStrategy` (`max(min(e^n, 20000), 1000)`, redis-connection.js:113) never gives up, so ioredis never reaches `end` and the connection reconnects.
- **The fail-fast options only help once the connection has been ready.** When Redis was down at boot, `add()` waits on `RedisConnection.initializing` (redis-connection.js:150/271), and that promise resolves only on `ready`. In that case only `withTimeout` protects the request, which is why it matters that every call is wrapped.

## Critical
None.

## Important (non-blocking; fix in this phase or in the W8 follow-up)
1. **No test covers the "503 + revert" success criterion.**
   - Files: `imports.service.ts:139-145`, `media.service.ts:109-114`.
   - Scenario: `queue-producers-fail-fast.e2e-spec.ts:52-64` proves that `ImportQueue`/`MediaQueue` reject in < 3 s. No test anywhere asserts `QUEUE_UNAVAILABLE` (grep finds it only in `src`) or that the status is reverted. The phase success criterion is "fails in < 3 s with 503 `QUEUE_UNAVAILABLE` and the status is reverted".
   - Fix: add one e2e case that overrides the `ImportQueue` provider with `new ImportQueue(DEAD_ENV)`, calls the revalidate/validate route, and asserts 503 + `QUEUE_UNAVAILABLE`, status back to the source state, and elapsed time < 3 s. Do the same for media `complete` if cheap.
2. **The spec's risk note "dashboard shows errors instead of hanging" is only half true.**
   - File: `bull-board-mount.ts:50`.
   - What happens: after a blip, bull-board calls now reject at once (improved). If Redis has been down since API boot, bull-board's own calls still wait on `initializing` with no timeout, so a dashboard request hangs until Redis is up.
   - This is pre-existing behaviour, not a regression.
   - Fix: none needed now. Correct the risk row or the docs note so on-call does not expect fail-fast there.

## Minor
1. **The production `skipIfClean` wiring has no test.**
   - File: `apps/worker/src/ranking-worker.ts:38`.
   - Both test harnesses call `recomputeSubEvent` without the flag (`test/support/ranking-worker-kit.ts:26`, `test/playwright/full-ui-worker-harness.ts:48`). So the one line that makes the queue handler opt in is never exercised. The dedupe spec calls the processor directly.
   - Accept as is, or add an assertion in a worker-level test.
2. **The clean path still does a setting read before its early return.**
   - File: `ranking-recompute-processor.ts:22`.
   - `readSetting(...)` runs before the transaction and the mark check, so a `'clean'` job still costs one setting read, a transaction and an advisory lock.
   - It is cheap. Moving the setting read after the clean check would match "without loading" literally. Optional.
3. **A late remove/add can race a user retry.**
   - File: `media-queue.ts:30-48`.
   - Scenario: Redis is down at boot, so the IIFE stays pending past the timeout, the status is reverted, and the IIFE lands later. If that late `media-<id>` job is **active** at the moment the user's retry sets PROCESSING:
     - `remove` is a no-op on the active job and `add` is ignored (same id);
     - the late job read AWAITING_UPLOAD and skips, so the asset stays PROCESSING with no job.
   - The window is very small, and the stuck-PROCESSING recovery from earlier phases (if any) covers it. Note only.
4. **Enqueues dropped during retry backoff rely on the sweep.**
   - Dedupe drops an enqueue while job A is in retry backoff (delayed, up to about 75 s over 5 attempts). If A then exhausts its retries, those later changes are recovered only by the 10-min dirty sweep. Before this change they had their own job, which would most likely have failed for the same reason.
   - Acceptable. Worth one line in the worker/queue docs.
5. **Connection errors are now logged once per producer connection.**
   - There are 14 producer connections (7 services + 7 bull-board queues). A Redis outage gives up to 14 warn lines per reconnect cycle (1-20 s). Before, import, media and bull-board went to `console.error`. The volume is the same; it is now structured pino output.
   - Fine. Mention it in the ops notes.
6. **A blip during the version check permanently breaks that producer.**
   - Scenario: the connection drops during BullMQ's post-ready `INFO` version check (redis-connection.js:275). `maxRetriesPerRequest: 1` then flushes it after about 2 reconnect attempts, and `initializing` rejects permanently, so that producer is broken until the process restarts.
   - The window is sub-millisecond, and the 5 producers that already had these options carried the same risk. Note only.
7. **The burst-test drain check counts the whole ranking queue.**
   - File: `ranking-recompute-race.e2e-spec.ts:72-78`.
   - "Drained" counts every job on the ranking queue under the shared prefix. That is safe because `fileParallelism: false`, but a stray dev worker or another agent on the same Redis db and prefix would slow it down or make it time out.

## Concurrency / dedupe semantics (verified against BullMQ 6.5.1 Lua)
- **Waiting job + new enqueue → dropped** (`deduplicateJobWithoutReplace.lua:51-70`). The waiting job reads the DB when it runs.
- **Active job + enqueue → stored as `dn:<id>`, last one wins** (`storeDeduplicatedNextJob.lua:12-54`). `moveToFinished-14.lua:135-141` requeues it on both completed **and** final-failed. Retries and stalls keep `dn` until A finalises.
- **A stale key (job hash gone) is recovered** (`recoverStaleDeduplicationKey.lua`).
- **No lost update on "confirm arrives mid-run".** All 14 enqueue paths mark dirty inside the writer's transaction (`markRankingDirty` takes `lockSubEventsInOrder`, and `GREATEST(now, prev+1ms)` is strictly increasing). In the race where the commit lands after A cleared the mark, A is still in `active` until moveToFinished, so the commit's enqueue becomes `dn` and the follow-up run sees the new mark.
- **`skipIfClean` is safe for the same reason:**
  - a null mark means a run started after the last commit's mark, and its clear succeeded;
  - under READ COMMITTED, a commit that lands between A's mark read and its clear changes the mark, so the compare-and-clear misses and leaves it set;
  - `draw-post-publish` enqueues only after `finish()` marks.
- **Snapshot jobs are unaffected:** no `deduplication` (asserted in the unit test), and the random id is still returned to the caller.
- **Readiness:** the 3000 ms timeout is unchanged. `detail` is now 'timed out after 3000 ms', and no test asserts it. The Redis probe uses `REDIS_CONNECTION`, not a producer queue, so it is unaffected.

## Security
The listener logs `safeErrorSummary`, which keeps only allowlisted type/code (observed: `{"type":"Error","code":"ECONNREFUSED"}`). No URL, credentials or message are logged. Payloads are unchanged.

## Public-mail worker failures: classification = ENVIRONMENT (not P06, not pre-existing code)
| Run | Result |
|---|---|
| p06 branch, test.env sourced, 4 files | 4 files, 24/24 passed |
| `F:\wtt` main (HEAD `a14d4e4`, docs-only dirty), same env, same 4 files | 4 files, 24/24 passed |
| p06 branch, `DATABASE_URL`/`MAILPIT_API_URL`/`REDIS_URL` unset | 4 files failed: "… tests require a valid DATABASE_URL", then `Cannot read properties of undefined ($disconnect/publicUser/…)` |

- The worker has no vitest config that loads env. The API config only loads `../../.env` if it exists, and no `.env` exists in either tree.
- So these specs fail whenever the test env is not sourced in that shell.
- P06 touches no worker public-mail code. The worker diff is limited to `ranking-worker.ts` and `ranking-recompute-processor.ts`.
- A shared Mailpit could also add flakiness under concurrent agents, but none was seen in these runs.

## Safe to commit?
Yes. Important item 1 can be a follow-up test, and item 2 is a docs/risk-note correction.

## Unresolved questions
1. Should bull-board get a request-level timeout for the "Redis down since boot" case, or is that accepted (pre-existing)?
2. Is there an existing recovery for media assets stuck in PROCESSING (relevant to minor item 3)?
