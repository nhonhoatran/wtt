# Code review: phase 40a (API error-report throttling, queue dashboard bounds)

Branch `w8/p40a` (a28e317, 7c220c6, 614f290), worktree `F:/wtt-wt/p40a`. Read-only review, no code edited.

## Scope
- Files: `apps/api/src/common/filters/{error-report-throttle.ts,+test, http-exception.filter.ts,+test}`, `apps/api/src/modules/queue/{bull-board-readiness.ts,+test, bull-board-mount.ts, producer-queue.ts}`, `apps/api/test/{bull-board-redis-down, best-placed-qualifiers, admin-registrations-concurrency}.e2e-spec.ts`. +444/-34.
- Checks run (env w1-p36c, `_test` DB): `tsc --noEmit` passes, eslint on the changed files is clean. vitest `src/common/filters src/modules/queue` plus the bull-board-redis-down, bull-board-access, queue-producers-fail-fast, queue-producers-redis-down-revert, error-tracking and job-health e2e files: 10 files, 79/79 pass.
- Probes (scratchpad, worktree untouched):
  1. Node 26 abort flags: the client drops mid-body → `complete=false, aborted=true, destroyed=true`, error `ECONNRESET 'aborted'`, `res.destroyed=true`. For a GET, `complete` is true from the first microtask on. For a POST whose body was never read, `complete=false, destroyed=false`.
  2. Real BullMQ 6.5.1 queue behind a TCP proxy to the shared Redis, then the proxy is killed (Redis down after boot): `waitUntilReady()` resolves in 0 ms and `getJobCounts` rejects in 1 ms with "Stream isn't writeable…".
  3. Heap use while a never-ready queue makes requests wait: about 3.6 KB stays allocated per dashboard request.

## Overall
The changes are small, readable and close to the spec. Response codes, `Retry-After` and log levels stay the same for every Nest route. Throttle state is capped: the filter holds at most 6 keys, and the producer holds one entry per fixed QueueName. The abort check needs "request not complete", and Node probe 1 confirms that rule. Readiness runs after `guard`, so 401 behaviour is unchanged (the e2e test proves the order). The weak point is the dashboard readiness. It only knows whether the first connection was made, so it does not cover the more common outage, when Redis drops after the API has started.

## Critical
None.

## High
**H1. Once the first connection succeeds, the dashboard always counts as ready. A Redis outage after boot gives 500 `INTERNAL_ERROR` plus an unthrottled `error` log on every poll, not the 503 required by req 6.**
- Where: `bull-board-readiness.ts:26-29`, `bull-board-mount.ts:67-72`.
- Cause: `queue.waitUntilReady()` awaits BullMQ's shared `RedisConnection.initializing` promise (`redis-queue-backend.js:187-188`, `redis-connection.js:237-238`). That promise settles once and stays resolved. Probe 2 shows it resolves in 0 ms during an outage after boot, so the middleware sets `ready = true` and calls `next()`.
- Failure scenario: Redis restarts at 14:00 while an admin has the dashboard open. bull-board handlers fail in about 1 ms because of `enableOfflineQueue:false`. The error handler sees `isReady() === true` and answers 500 `INTERNAL_ERROR`. It also writes `logger.error('queue dashboard handler failed')` for every API request: the UI polls queues and redis stats every few seconds per tab. On main this case was 500 with the raw message and no log. The status is unchanged, but there is a new unthrottled error-log stream, which goes against the goal of this phase.
- Fix: decide readiness from the live client status, not from the latched promise:
  ```ts
  const clients = await withTimeout(Promise.all(queues.map((q) => q.waitUntilReady().then(() => q.client))), waitMs);
  if (clients.some((c) => c.status !== 'ready')) → ready = false; 503
  ```
  Then either let `isReady()` read the live status, or keep the flag, which is now accurate because the middleware sets it on every `/api/*` request. Also throttle the error-handler log, keyed by code, with `createReportThrottle`. Add a unit test where `waitUntilReady` resolves but `client.status` is `'reconnecting'`.

## Medium
**M1. The error-handler override (req 6) and the `as 500` cast have no test.**
- Where: `bull-board-mount.ts:67-72`.
- Why it matters: the e2e test with Redis down since boot is always answered by the readiness middleware, so its write case never reaches the handler. Nothing proves that 503 or 500 comes from the override, or that the raw message no longer appears in the error-handler path.
- What I verified: `ExpressAdapter` reads `this.errorHandler` when a request fails and calls `res.status(response.status).send(body)`, so the late override and the numeric 503 do work at runtime. Only a test is missing.
- Fix: a unit test that calls `createBullBoard` with a fake adapter whose handler throws, for both readiness states. Alternatively, an e2e test using the probe-2 proxy pattern, after H1 is fixed.

**M2. The producer reconnect-log throttle (req 7) has no test.**
- Where: `producer-queue.ts:10-19,34-39`.
- It reuses the tested throttle, but the wiring has no direct test: one shared throttle per name across instances, `shouldReport(name)` called on a throttle whose `codes` list is `[name]`, and the `suppressed` field. ImportQueue, MediaQueue and BullBoard share one throttle per name, so whichever logs first hides the others. That matches "per queue name", but the `context` (logger) of the hidden lines is lost. One test with a fake `Queue` emitter would be enough, if the ownership rules allow it.

## Low
- **L1. Memory held per waiting dashboard request while Redis has been down since boot.** `bull-board-readiness.ts:26`. Each request adds 6 async waiters, plus `Promise.all` and the race, to the never-settling `initializing` promise. Probe 3 measured about 3.6 KB per request, released only when Redis comes back. One tab polling every 5 s holds about 2.6 MB/hour. No ioredis listener is added per request: bullmq attaches its listeners once inside `init()`. Fix: reuse a single cached aggregate promise for `Promise.all(waitUntilReady)`, rebuild it if it rejects, and race each request's own timeout against it.
- **L2. The override turns bull-board body-parser 4xx into 500.** bull-board's sub-router runs `express.json()`. Malformed JSON (400) or an oversize body (413) used to keep `error.statusCode` and now becomes 500 `INTERNAL_ERROR` plus an error log. This is admin-only and the UI sends valid JSON. Fix: if `error.statusCode` is a number below 500, return that status with code `BAD_REQUEST`, still without the message. The loss of BullMQ's own "job is not in failed state" messages in UI toasts is a deliberate result of the spec.
- **L3. Case-variant paths skip readiness.** `bull-board-readiness.ts:25`. `startsWith('/api/')` is case-sensitive, while Express routing is not (`/API/queues` reaches the bull-board route). An admin who enters the path by hand gets the old hang while Redis has been down since boot. Low because only admins can reach it and it only hurts the caller. Fix: `req.path.toLowerCase().startsWith('/api/')`. The guard's `touch` check has the same pattern from before.
- **L4. The readiness flag is shared across concurrent requests.** If request A passes, request B times out, and then A's handler hits a real bug, A is answered 503 `QUEUES_UNAVAILABLE`. This is harmless and goes away with the H1 fix that reads live status.
- **L5. Narrow false-positive path for abort classification.** `error-report-throttle.ts:63-66`. On an upload route whose body has not been read yet, a server-side failure that carries `code: 'ECONNRESET'` would be logged as `warn` "client aborted request" and throttled, hiding a real 500. Today nothing outbound runs before the body is read on those routes except Prisma, whose errors carry P-codes, and S3 `put` buffers the whole body before `PutObject`. So I found no live path. Note it for future upload handlers.
- **L6. `suppressed` can carry counts from an earlier burst.** `pending` is never reset when a window ends without a new report. So the first report of an outage days later says `suppressed: n` with n from the previous outage. The spec's literal meaning ("since the last report") allows this. Mention it in the 40e docs.
- **L7. Cosmetic: the JSDoc now sits on the constant.** `best-placed-qualifiers.e2e-spec.ts:11-14`. The new comment and constant were inserted between the file's `/** 15 entries … */` JSDoc and `describe`, so the JSDoc is attached to `HEAVY_CASE_TIMEOUT_MS`.
- **L8. Test-order assumption in the filter tests.** The filter test spies are installed when the file is collected and never restored. The fake clock starts in 2035 so that earlier real-clock tests cannot block a window. Running with `--sequence.shuffle` would put real-clock tests after fake-clock ones. Nothing asserts on them today, so it is harmless. `createReportThrottle` with an injected `now` makes the throttle itself fully deterministic.

## Focus checklist
- Codes, Retry-After and logs per class: unchanged. DB_BUSY_RETRY: 503 + `Retry-After: 2` + `warn` (unit test). Abort keeps the status and only drops to `warn`. Ordinary 500s are still reported every time (unit test).
- Throttle keying: capped and per key. Module state is handled in tests through the clock offset (L8).
- headersSent / socket destroyed: the write is skipped only when the request was aborted and `res.destroyed || socket.destroyed`. Probe 1 confirms `res.destroyed` is true on a real abort. Writing after headers were sent (a failure mid-download) throws `ERR_HTTP_HEADERS_SENT` exactly as on main, so this is not a regression.
- Readiness scope: only `/api/*` after the guard. 401 is unchanged (e2e). No driver message reaches the client (unit and e2e). The 2 s bound holds (fake timers, e2e under 3 s). Pending promises: see L1. Stale state: see H1 and L4.
- `as 500`: safe at runtime (the adapter passes the number through), but the type is wrong. Import bull-board's `HTTPStatus` type and cast through `unknown`, or leave it with the comment.
- Spec timeouts: 15 s on all 5 cases of best-placed (each plays groups) and on 1 of the 4 concurrency cases. Assertions and retries are unchanged, and a comment gives the reason. A regression that makes these cases more than 3× slower would still fail. Acceptable.

## Positive
- `createReportThrottle` has an injected clock and no timers, and its tests check the exact boundary (59 999 ms / 60 000 ms).
- The abort rule is conservative: it needs an incomplete request, and Node 26 confirms GETs are complete before the filter runs.
- The readiness wait is per request and leaves no timers behind (`getTimerCount() === 0`). The e2e test uses a dead port, so the shared Redis is never touched.

## Recommended actions
1. H1: check `client.status === 'ready'` in the middleware, add a unit test for "resolved but reconnecting", and throttle the error-handler log.
2. M1: add a test for the error-handler override (503 and 500, no raw message).
3. Optional: L1 cached aggregate promise, L2 keep 4xx, L3 lower-case the path check, M2 producer-throttle test.

## Metrics
- Typecheck: pass. Lint on changed files: 0 issues. Targeted tests: 79/79.
- Coverage of new branches: throttle, filter and readiness middleware are well covered. Error-handler override: 0. Producer log throttle: 0.

## Score
7.5/10

## Unresolved questions
- Should the bull-board error-handler log be throttled like the producer log, keyed by `QUEUES_UNAVAILABLE` / `INTERNAL_ERROR`? I recommend yes.
- Should H1 be fixed in 40a, or recorded for 40e/next? It is an admin-only dashboard, the status matches main, and there is no data risk. The only cost is log noise.

**Status:** DONE_WITH_CONCERNS
**Summary:** 40a meets the spec for the filter, throttle, abort and producer-log parts, and all targeted tests pass. The dashboard readiness only covers Redis being down since boot. After the first connection it always reports ready, so an outage after boot gives 500 plus an unthrottled error log per poll instead of 503 (H1). The error-handler override has no test (M1).
**Concerns:** H1 (readiness from the latched BullMQ `initializing` promise), M1, M2 test gaps; L1 about 3.6 KB held per waiting request during an outage since boot.

---

## Re-check (03ef67e, 1471798, 146e4e7)

**Checks run** (env w1-p36c, `_test` DB, shared Redis never stopped):
- `tsc --noEmit` passes, and eslint on `src/modules/queue` and the new e2e file is clean.
- vitest `src/modules/queue`, `src/common/filters` and the bull-board-redis-down, bull-board-redis-dropped and bull-board-access e2e files: **8 files, 75/75 pass**.

### Status of each earlier finding
- **H1: fixed.** The middleware now also requires the live ioredis `status === 'ready'` (`bull-board-readiness.ts:31-42`). A unit test covers "resolved but reconnecting", and the e2e `bull-board-redis-dropped` cuts a local proxy: 200, then 503 `QUEUES_UNAVAILABLE` in under 3 s. This matches probe 2: in a post-boot outage the status is `reconnecting`/`connecting`, never `ready`, so the request fails fast without waiting for the 2 s bound.
- **M1: fixed.** `createBullBoardErrorHandler` is extracted. Unit tests cover 503 vs 500, that the raw message is never returned or logged, the per-code log throttle with `suppressed`, and that 4xx is kept and not logged.
- **M2: fixed.** The throttle key is now (logger instance, queue name) through a WeakMap, so memory stays bounded and loggers that are no longer used can be garbage-collected. The new `producer-queue.test.ts` mocks bullmq, uses a fake clock, and covers the first line, the suppressed count, independent names and independent loggers.
- **L1: fixed.** One in-flight check is shared and reset by `.finally`. During an outage since boot it stays pending, so each request now adds only its own `Promise.race` reaction, not 6 waiters plus `Promise.all`.
- **L2, L3, L7: fixed.** L4 is mostly gone because the flag is now refreshed on every API request. L5, L6 and L8 are left as accepted.

### Reliance on BullMQ internals
- **A public, typed API does exist in 6.5.1.** The developer report says otherwise, but `QueueBase.getBackend(): B` is documented in `queue-base.d.ts:37-50` ("Datastore-specific escape hatches (e.g. the raw Redis client) live on the concrete backend…"). `Queue` defaults `B = RedisQueueBackend` (`queue.d.ts:101`), and that class declares `get client(): Promise<RedisClient>` (`redis-queue-backend.d.ts:100`). `backend` itself is also a public field (`queue-base.d.ts:19`; `getBackend()` just returns it, `queue-base.js:58-60`). bull-board 9.10.5 reads the client the same way: `queue.getBackend()?.client`, with a fallback to `queue.client` (`bullMQ.js:38-45`).
- **Recommendation (Low, not blocking):** use `queue.getBackend().client` with the real type instead of the hand-written structural `backend?` interface. Correct the code comment ("not public API") and the report line.
- **If the shape changes:**
  - No backend or no client: the status is `undefined`, which is treated as ready, so the check falls back to first-connection readiness. It fails open, which is acceptable.
  - The `client` getter throws, or the status names change (for example an ioredis `Cluster` reports `connect`): every request gets 503. It fails closed on the happy path.
  - On a bullmq upgrade, `bull-board-access` (expects 200 with real Redis) and `bull-board-redis-dropped` (expects 200 before the cut) would both fail, so the e2e tests catch this. Acceptable because only an admin dashboard is affected.

### Happy-path safety
- With Redis up, each `/api/*` request resolves already-resolved promises in a few microtasks, and concurrent requests share one check. Static assets and the HTML shell still skip it.
- The guard still runs first (redis-down e2e: signed-out caller gets 401).
- The bull-board-access e2e (200 for admin, 401 and 403 as before) passes.

### New tests
- The readiness and error-handler unit tests are deterministic: fake timers and an injected `now`.
- `bull-board-redis-dropped.e2e-spec.ts` cuts only its own proxy and puts `REDIS_URL` back in `finally`. Closing the proxy server a second time in `afterAll` has no callback, so it does not throw.
- **Small timing assumption (Low):** after the cut, the 503 depends on ioredis seeing the socket close before the middleware reads `status`. The guard's DB round trip runs in between, so this is reliable in practice. If it ever loses the race, the symptom would be a 500 (from the error handler), not a hang.
- **Cosmetic (Low):** a 413 from the error handler carries code `BAD_REQUEST`.

### Updated score: 9/10
### Merge blockers: none
Optional before merge: switch to `getBackend()` and fix the "not public API" comment and report line.

**Status:** DONE
**Summary:** The fix commits resolve H1, M1, M2, L1, L2, L3 and L7, and the redis-down, redis-dropped and bull-board-access e2e tests plus the units pass (75/75). The internals concern is smaller than reported: BullMQ 6.5.1 exposes the client through the public, typed `getBackend()` accessor, which bull-board itself uses. Switching to it is a non-blocking cleanup. If the client shape changes, the check either falls back to first-connection readiness or answers 503, and the e2e tests would catch it.
