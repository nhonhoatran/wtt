# Phase 40a — API error-report throttling and queue dashboard bounds (Group AG)

**Status: Done, merged into main (27edbef, 2026-12-05)** · **Schema migration: none** · **Effort ~1 d** · **Depends on:** main 6e69bd3. File-disjoint from 40b, 40c, 40d, 40e.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40a-api-error-reporting-and-queue-dashboard-bounds.md`
Worktree `F:/wtt-wt/p40a`, branch `w8/p40a` from main.

## Context links
- Parent: [phase-40](phase-40-runtime-client-and-release-hygiene.md) req 1, 2; verification of req 3, 13, 14.
- Audit: [backend audit](../reports/code-reviewer-261130-0924-backend-refactor-audit.md) F12 (worker health), queue fail-fast (phase 06).
- Rules: [code-standards](../../docs/code-standards.md) "Lỗi database", "Worker và queue", "Theo dõi lỗi và job".
- W7 gate follow-up (plan.md "W7 result"): `best-placed-qualifiers` and `admin-registrations-concurrency` flake on the 5 s test timeout under load.

## Already on main (verify, do not redo)
- **Req 3 (pg pin): nothing to pin.** No tracked source imports `pg` (only `spikes/`, which is not built). Runtime reaches `pg` through `@prisma/adapter-pg` 7.10.1 (`packages/db/src/prisma-client-factory.ts:1`, `packages/db/package.json:31`); the lockfile resolves it. Decision: no direct pin (no speculative transitive pin).
- **Req 13 (worker F12): done.** `/health` reports `redis`, per-queue activity and `revalidateWaiting`, and answers 503 once Redis has been away > 30 s (`apps/worker/src/worker-health-server.ts:13-28,47-67`, wired at `main.ts:70-72`). `stopAll` stops workers in parallel under `WORKER_SHUTDOWN_DEADLINE_MS` 20 s (`worker-shutdown.ts:14-38`, `main.ts:90-100`), below `stop_grace_period: 30s` (`docker-compose.yml:127-128`). The compose healthcheck uses `wget -qO-`, which fails on 503, so ready/unready is distinguished (`docker-compose.yml:129-134`).
- **Req 14 (36a queue failure paths): done.** Imports and media answer `503 QUEUE_UNAVAILABLE` and revert status (`imports.service.ts:150`, `media.service.ts:118-127`), pinned by `test/queue-producers-redis-down-revert.e2e-spec.ts:47-82` and `test/media-import-committed-tails.e2e-spec.ts:124-177`.

## Current behaviour (verified, open parts)
- `HttpExceptionFilter` throttles only `QUEUES_UNAVAILABLE` (`http-exception.filter.ts:65-76`) with a module-level `Date.now()` clock (not testable). `DB_BUSY_RETRY` (incl. `57014`) is never reported. `QUEUE_UNAVAILABLE`, `SERVICE_UNAVAILABLE` (receipt storage over budget) and `RECEIPT_UPLOAD_UNAVAILABLE` are reported on every request.
- A client that aborts an upload mid-body (receipt or media) surfaces as an unmapped error → 500 `INTERNAL_ERROR`, `error` log and one tracker event per abort (`media-upload-stream.ts:52-59` rethrows; `registration-receipt.service.ts:57-58`).
- Bull-board queues come from `createProducerQueue` (`bull-board-mount.ts:45-54`). With Redis down since boot, bull-board API handlers await the BullMQ client, which waits for `ready` with no bound; requests hang. bull-board's default error handler returns 500 with the raw driver message. Each of the 6 queue connections logs a `warn` on every reconnect attempt (`producer-queue.ts:22`).

## Requirements (→ phase-40 numbers)
1. **(req 1)** Extract the throttle into `common/filters/error-report-throttle.ts`: `createReportThrottle({ codes, gapMs = 60_000, now = Date.now })` returning `shouldReport(key)` and `suppressedSince(key)`. Throttled keys: `QUEUES_UNAVAILABLE`, `QUEUE_UNAVAILABLE`, `DB_BUSY_RETRY`, `SERVICE_UNAVAILABLE`, `RECEIPT_UPLOAD_UNAVAILABLE`, `CLIENT_ABORTED`. Other 5xx codes are reported every time, as today.
2. **(req 1)** `DB_BUSY_RETRY` is now reported at most once a minute (today: never). Log level stays `warn` (`database busy`), `Retry-After: 2` and status 503 unchanged.
3. **(req 1)** Client abort: when the request was aborted by the client (`req.aborted`, or `req.destroyed && !req.complete`, or an `ECONNRESET`/`ERR_STREAM_PREMATURE_CLOSE` error while the request is not complete), log `warn` `client aborted request` with the route template, report under key `CLIENT_ABORTED` (throttled), and keep the status the filter would have sent. If the socket is already destroyed, skip writing the body.
4. **(req 1)** When a throttled key reports again, the `warn`/`error` log carries `suppressed: <n>` (count since the last report). No new tracker fields (allowlist unchanged).
5. **(req 2)** New `modules/queue/bull-board-readiness.ts`: Express middleware mounted between `guard` and the bull-board router, for bull-board `/api/*` paths only. It waits for every queue client to be ready for at most `BULL_BOARD_READY_WAIT_MS = 2_000` (fixed constant, like `PRODUCER_ENQUEUE_TIMEOUT_MS`), then answers `503 { error: { code: 'QUEUES_UNAVAILABLE', message: 'QUEUES_UNAVAILABLE' } }` (same body style as `guard`'s `deny`). Static assets and the HTML shell are unaffected.
6. **(req 2)** Override bull-board's error handler after `createBullBoard` (`serverAdapter.setErrorHandler`) so any handler error answers 503 `QUEUES_UNAVAILABLE` when Redis is not ready, else 500 `INTERNAL_ERROR`; never the raw message. Log once through the existing `logger.error` with `safeErrorSummary`.
7. **(req 2)** Reconnect noise: `createProducerQueue` logs the connection `warn` at most once a minute per queue name, with the suppressed count. Retry strategy and fail-fast options unchanged, so imports/media keep their bounded 503.
8. **(W7 follow-up)** `best-placed-qualifiers.e2e-spec.ts` and `admin-registrations-concurrency.e2e-spec.ts`: raise the per-test timeout of the heavy cases only (15 s), with a comment naming the load reason. No assertion change, no retries.

## Decisions taken
- No pg pin (req 3), no worker change (req 13), no producer change beyond log throttling (req 14). Recorded above with evidence.
- No switch: telemetry and log volume only; HTTP status, body and headers of every existing route stay the same. The bull-board 503 replaces a hang on an admin-only dashboard.
- Bull-board waits on the queue client, not on the shared `REDIS_CONNECTION`: they are separate connections.

## Related code files
- **Modify:** `apps/api/src/common/filters/{http-exception.filter.ts,http-exception.filter.test.ts}` · `apps/api/src/modules/queue/{bull-board-mount.ts,producer-queue.ts}` · `apps/api/test/{best-placed-qualifiers.e2e-spec.ts,admin-registrations-concurrency.e2e-spec.ts}`.
- **Create:** `apps/api/src/common/filters/error-report-throttle.ts` (+ `.test.ts`) · `apps/api/src/modules/queue/bull-board-readiness.ts` (+ `.test.ts`) · `apps/api/test/bull-board-redis-down.e2e-spec.ts`.
- **Must not touch:** `media-upload-stream.ts`, `registration-receipt.service.ts` (classification lives in the filter), `apps/worker/**`, `docs/**` (40e writes the docs), every file in 40b–40e.
- **V2 overlap:** VTTF 02c may edit `http-exception.filter.ts` only if `fields` were missing for 422 (they are already passed, `http-exception.filter.ts:54-61`). 40a lands before V2-C; 02c rebases.

## Implementation steps
1. Write the failing tests first (throttle unit with an injected clock; filter tests for `DB_BUSY_RETRY` report-once, client abort, suppressed count; readiness middleware unit; Redis-down e2e). Confirm red on main.
2. `error-report-throttle.ts`; switch the filter to it; keep `toErrorBody` and exports unchanged.
3. Client-abort detection in the filter (helper `isClientAbort(req, exception)` in the throttle file or filter, filter stays < 200 lines).
4. `bull-board-readiness.ts` (race `queue.waitUntilReady()` against the bound per request; no shared promise that stays rejected), mount in `mountBullBoard`, override the error handler.
5. Log throttle in `createProducerQueue`.
6. Spec timeouts.
7. Checks, then tester and code-reviewer.

## Tests
- **Unit** `error-report-throttle.test.ts`: first report passes; within 60 s suppressed and counted; at 60 s passes with `suppressed`; keys are independent; unlisted keys always pass. Clock injected, no timers.
- **Unit** `http-exception.filter.test.ts` (extend): `DB_BUSY_RETRY` → 503 + `Retry-After: 2` + `warn`, reported once per window; `SERVICE_UNAVAILABLE`/`RECEIPT_UPLOAD_UNAVAILABLE` reported once per window, status unchanged; aborted request → `warn`, no `error` log, report key `CLIENT_ABORTED`, status unchanged; an ordinary 500 still reported every time. Reporter replaced by a spy on `apiErrorReporter.report`.
- **Unit** `bull-board-readiness.test.ts`: ready queue → `next()`; never-ready queue → 503 `QUEUES_UNAVAILABLE` after the bound (fake timers); non-`/api/` path passes through.
- **E2E** `bull-board-redis-down.e2e-spec.ts` (real Postgres; dead Redis `redis://127.0.0.1:1` as in `queue-producers-redis-down-revert.e2e-spec.ts:14`): an ADMIN `GET {BULL_BOARD_PATH}/api/queues` answers 503 `QUEUES_UNAVAILABLE` within 3 s; signed-out still 401; with the real Redis, `bull-board-access.e2e-spec.ts` stays green (normal operation).
- **Regression:** `bull-board-access`, `queue-producers-fail-fast`, `queue-producers-redis-down-revert`, `media-import-committed-tails`, `error-tracking`, `job-health`, `db-error-map.test.ts`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm turbo run lint typecheck --filter @kamito/api
pnpm --filter @kamito/api exec vitest run src/common/filters src/modules/queue test/bull-board-redis-down.e2e-spec.ts test/bull-board-access.e2e-spec.ts test/queue-producers-fail-fast.e2e-spec.ts test/queue-producers-redis-down-revert.e2e-spec.ts test/media-import-committed-tails.e2e-spec.ts test/error-tracking.e2e-spec.ts test/job-health.e2e-spec.ts test/best-placed-qualifiers.e2e-spec.ts test/admin-registrations-concurrency.e2e-spec.ts
```

## Success criteria
- Throttle tests pass with a controlled clock; at most one tracker event per key per minute for the six keys.
- Every existing route keeps its status, body and `Retry-After`; the filter unit tests prove it.
- Dashboard API requests answer within the bound (≤ 3 s in the e2e) when Redis has been down since boot; normal-Redis tests unchanged.
- No raw driver message in any bull-board response.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| Abort detection misclassifies a real server failure | L×M | require "request not complete" plus abort signal; ordinary 500s keep `error` and per-event reporting (unit test) |
| `waitUntilReady` keeps a listener per waiting request | L×L | bound per request; listener removed on timeout (unit test with fake timers) |
| Reporting `DB_BUSY_RETRY` adds noise | L×L | once a minute per code; log level unchanged |
| Spec timeouts hide a real slowdown | L×M | heavy cases only, 15 s, comment with the reason; assertions unchanged |

## Security
- Bull-board stays behind `guard` (session, password-change gate, `queues.read/manage`, Origin); readiness runs after it, so a signed-out caller never learns Redis state.
- Reports keep the tracker allowlist; logs carry route template, code, counts only.

## Rollback
Revert the branch commit. No schema or setting.

## Next steps
- 40e documents the throttle keys and the dashboard bound in `code-standards.md` and `deployment-guide.md`.

## Unresolved questions
- None blocking. Optional: should the worker's own Redis `error` events use the same once-a-minute log throttle? Default: no (worker already limits to 60 s per queue).

## Gate result (2026-12-05)
- Work: `w8/p40a` commits a28e317, 7c220c6, 614f290; review fixes 03ef67e, 1471798, 146e4e7; accessor cleanup after 146e4e7. Gated on `w8/p40-int` 0e39f45. Not merged into main.
- Review (`code-reviewer-261205-p40a.md`): 7.5/10 first pass, 9/10 after fixes. H1 (live client status check), M1 (error-handler tests), M2 (producer throttle test) fixed. L1–L4, L7 fixed or superseded; L5, L6, L8 accepted.
- Gate (`tester-261205-p40abd-regression-gate.md`): targeted API 148/148 over 24 files; lint and typecheck 18/18; API full run 1521 pass, 2 fail on the gate-DB login-limit pair only (env, passes 14/14 on a clean DB).
- Success criteria: throttle clock tests, one event per key per minute, route status/body/`Retry-After` unchanged, dashboard 503 within 3 s with Redis down since boot (`bull-board-redis-down`, `bull-board-redis-dropped`), no raw driver message. Evidenced.
- Carried to 40e: teardown log noise (see 40e); L6 `suppressed` carry-over note for the docs.
