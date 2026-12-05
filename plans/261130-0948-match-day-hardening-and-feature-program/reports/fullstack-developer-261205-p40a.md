# Phase 40a implementation report

Branch w8/p40a (F:/wtt-wt/p40a), 3 commits on b353f18: a28e317 (filter + throttle), 7c220c6 (dashboard bound + reconnect log), 614f290 (spec timeouts). Not pushed.

## Done
- error-report-throttle.ts (+test): createReportThrottle (injectable clock), isClientAbort. Six keys throttled.
- http-exception.filter.ts: uses throttle; DB_BUSY_RETRY reported once/min (warn, 503, Retry-After 2 unchanged); abort -> warn "client aborted request" + route, key CLIENT_ABORTED, status kept, body skipped if socket destroyed; `suppressed` in log on re-report; other 5xx still every time.
- bull-board-readiness.ts (+test), mounted after guard; error handler override (503 QUEUES_UNAVAILABLE if last readiness check failed, else 500 INTERNAL_ERROR, logged once via logger.error + safeErrorSummary).
- producer-queue.ts: connection warn once/min per queue name with `suppressed`.
- Spec timeouts: best-placed-qualifiers (5 group-playing cases), admin-registrations-concurrency ("racing a draw publish"), 15 s, assertions untouched.

## Validation (env w1p36c _test, Redis 12)
- turbo build deps, lint, typecheck @kamito/api: pass.
- Run of spec's list: 13 files, 96/96 pass (new: throttle 7, filter 19->, readiness 8, bull-board-redis-down 3).
- Redis-down e2e uses dead port 127.0.0.1:1 by setting process.env.REDIS_URL only around app start; shared Redis untouched.

## Deviations / notes
- Did not run "red on main" step for e2e (would hang by design).
- bull-board HTTPStatus type omits 503: cast `as 500` with comment (runtime passes number to res.status).
- Abort handling only applies when status >= 500 (a 4xx stays a 4xx).
- Error-handler readiness = outcome of latest readiness check (handler is sync, cannot await the client).
- readiness: underlying waitUntilReady promise of a never-ready queue stays pending after timeout (bounded timer cleared; no shared promise). Listener cleanup is bullmq's.
- No dedicated unit test for producer-queue log throttle (file not in ownership list); it reuses the tested throttle.
- Existing filter test helper gained getRequest (DB_BUSY now reports).
- Filter test fake clock starts 2035 because earlier tests in the file use the real clock (module-level throttle).

## Open questions
- None blocking.

## Fixes after code review (commits 03ef67e, 1471798, 146e4e7)
- H1: readiness now also requires the live client status 'ready'. BullMQ 6.5.1 has no public `queue.client`; the live ioredis client is `queue.backend.client` (internal, noted in code; if the shape changes the live check is skipped). Shared in-flight check (L1), 2 s bound. Error-handler log throttled per code (once/min, `suppressed`). New e2e `bull-board-redis-dropped.e2e-spec.ts`: local TCP proxy to the real Redis, 200, then proxy cut -> 503 QUEUES_UNAVAILABLE < 3 s (shared Redis untouched). Unit: waitUntilReady resolved but status 'reconnecting' -> 503.
- M1: handler extracted to `createBullBoardErrorHandler` (readiness file) and unit-tested: 503 vs 500, no raw message, log throttle.
- M2: producer log throttle keyed per logger instance + queue name (WeakMap); new `producer-queue.test.ts` (mocked bullmq Queue, fake clock).
- L1 shared in-flight promise, L2 bull-board 4xx kept (BAD_REQUEST code, not logged), L3 case-insensitive path, L7 JSDoc restored.
- Skipped per coordinator: L4-L6, L8 (L4 mostly gone with H1; L6 suppressed carry-over to mention in 40e docs).
- Validation: lint + typecheck pass. 15 files / 107 tests pass (filters + queue units, redis-down, redis-dropped, access, fail-fast, redis-down-revert, media-import-committed-tails, error-tracking, job-health, best-placed-qualifiers, admin-registrations-concurrency).

## Cleanup: public backend accessor (commit after 146e4e7)
- Correction: the live client is read with `queue.getBackend().client` (public in BullMQ 6.5.1, same as bull-board); earlier line "internal API, `queue.backend.client`" is superseded. Typed via `Pick<Queue,'waitUntilReady'|'getBackend'>`.
- Fallback kept: getBackend throwing, client getter throwing or client promise rejecting -> treated ready (first-connection readiness decides), never a permanent 503. Three unit cases added.
- Re-run on p36c: queue unit tests + redis-down + redis-dropped + bull-board-access: 5 files / 28 tests pass; lint and typecheck pass. Shared Redis untouched.
