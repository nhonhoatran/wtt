# Code review: P12 Observability and failed-job alerting

Worktree `F:\wtt-wt\p12` (w1/p12-observability, base 1e49206), uncommitted. Read-only review. DB target printed first: `localhost:5433/kamito_tt_w1p12_test`.

**Score: 8/10. Safe to commit: yes.** With no DSN set (the default) nothing changes: the SDK is never started, no request goes out, no browser chunk loads, the CSP is unchanged, and both builds pass. Every problem found only shows up once a DSN is set. Fix I1-I4 (all in the shared options and the two browser entry files) before anyone sets a DSN, ideally in this phase.

## Verified by running
| Check | Result |
|---|---|
| API set of 8 files (job-health, error-tracking, health, permission-coverage, bull-board-access, logger-privacy, http-exception.filter, db-error-map) | 8 files / 56 tests pass |
| shared vitest | 170 pass |
| worker vitest (test.env sourced) | 109 pass |
| client vitest | 301 (294 pass + 7 skipped without test.env); the 2 Redis files pass with test.env (7 tests) |
| admin node:test | 142 pass |
| admin browser failed-jobs-card (`--test-concurrency=1`) | 8 pass (4 cases at 390 and 1440 px) |
| typecheck api/worker/client/admin, lint api/client/admin, `git diff --check` | clean |
| `pnpm --filter @kamito/client build`, `pnpm --filter @kamito/admin build` with no DSN | both succeed; `middleware.js` has no `@sentry/node`; the SDK is only in lazy chunks |
| Probe: importing `@sentry/node` without `init` | no uncaughtException/unhandledRejection listeners, no diagnostics_channel subscribers, no client; costs about 650 ms of cold import |
| Probe: `init(errorTrackingOptions(...))` against a local collector and a local target server | see I1, I2, M1 |

## Critical
None.

## Important (fix before a DSN is configured)
**I1. `tracesSampleRate: 0` turns tracing on in all 3 Node runtimes.** Location: `packages/shared/src/error-tracking.ts:108-112`. In @sentry/core 11.13, `hasSpansEnabled` is just `tracesSampleRate != null`. So `@sentry/node` adds `getTracingIntegrations()`: the probe showed 59 integrations (Http, Express, Graphql, Redis, Postgres, Prisma, PostgresJs and others) plus server-span subscriptions. Without the option there are 27. Spans are unsampled, but the instrumentation still runs on every pg, ioredis and Prisma call in the API, the worker and the Next server. The spec says "no tracing". Fix: drop `tracesSampleRate`. Once it is gone, `traceLifecycle: 'static'` and `beforeSendTransaction` are not needed either, so the deviation goes away. I probed the result: no tracing integrations and no warning.

**I2. Trace headers go out on every outgoing request.** Location: `error-tracking.ts` options, Node runtimes. The undici instrumentation adds headers even when spans are off, and `shouldPropagateTraceForUrl` returns true when no targets are set. The probe's outgoing fetch got `sentry-trace` and `baggage: sentry-environment=…,sentry-public_key=…,sentry-trace_id=…`. That means the revalidate call to the client, SMTP-over-HTTP providers, storage and any third-party API all get them. Fix: `tracePropagationTargets: []`. Probed: no headers are added.

**I3. Browser session tracking sends a request on every page view.** Location: `apps/client/src/lib/error-tracking/browser.ts`, `apps/admin/src/error-tracking.ts`. The default `browserSessionIntegration()` (sdk.js:34) sends a session envelope on every page load and route change. Session envelopes skip `beforeSend` and carry `attrs.user_agent`. So with a DSN set, every public visitor's IP and user agent reach the third-party collector on every navigation, not only when an error happens, which conflicts with "errors only". It also uses up collector quota. Fix: `integrations: (defaults) => defaults.filter((i) => i.name !== 'BrowserSession')` in the browser init. Optionally drop `ProcessSession` on the server too. The e2e only filters `"type":"event"` envelopes, so it does not see this.

**I4. Unhandled rejections stop crashing the process once a DSN is set.** Location: Node runtimes. `onUnhandledRejectionIntegration` defaults to `mode: 'warn'` (onunhandledrejection.js:8). Registering a listener disables Node's default `--unhandled-rejections=throw`. With a DSN, the API and the worker therefore keep running after an unhandled rejection, where today they crash and Docker restarts them. Behaviour changes just because a DSN was set. Fix: `onUnhandledRejectionIntegration({ mode: 'strict' })` in the server options. Strict mode captures the error, flushes, then exits, which keeps today's semantics.

## Medium
**M1. The cause chain is labelled in the wrong order.** Location: `error-tracking.ts:85`. Sentry puts linked causes first, so the original exception is the last entry of `exception.values`. The scrubber applies `hint.originalException` to index 0. Probe with `TypeError('fetch failed')` and cause `{code:'ECONNREFUSED'}`: both values came out as `TypeError` and ECONNREFUSED was lost. Nothing leaks, but you lose the diagnostic you most want from `fetch failed`. Fix: walk the chain. The last value is `original`, the one before it is `original.cause`, and so on, with `safeErrorSummary` applied to each.

**M2. Each snapshot loads 1,400 full job hashes to count failures.** Location: `apps/api/src/modules/health/job-health.service.ts:88-92`. `getFailed(0, 199)` on 7 queues does `Job.fromId` for each job: up to 1,400 HGETALLs, with data and stacktrace pulled into API memory. This runs on every 5 s cache miss, which can come from a monitor poll, from readiness, or from an admin window gaining focus. The BullMQ 6.5.1 `failed` ZSET is scored by finish time (`moveToFinished-14.lua:172 ZADD targetSet timestamp jobId`). Fix: `(await queue.client).zcount(queue.toKey('failed'), since, '+inf')` gives an exact count in O(log n) without loading any payload. It also removes the 200-job cap.

**M3. A job cut off by shutdown is marked failed instead of retried.** Location: `apps/worker/src/main.ts:101-104`. When a stop is still pending at the deadline, `prisma.$disconnect()` runs while Redis is still connected. The in-flight processor's next query fails, BullMQ `moveToFailed` uses up the attempt (it can be the final one, for example a mail or import), and the report is lost because the flush has already happened. Fix: when `result.pending.length` is non-zero, call `redis.disconnect()` before `prisma.$disconnect()`. The job then stalls and is retried by the next worker.

**M4. The shutdown tail can run past `stop_grace_period`.** Location: `main.ts` with `docker-compose.yml:126`. The worst case is 25 s deadline + 2 s flush + 3 s Prisma + 3 s quit = about 33 s, against a 30 s grace. With a pending stop it is about 30 s. Either case can end in SIGKILL (exit 137) before `process.exit`. Fix: default `WORKER_SHUTDOWN_DEADLINE_MS=20000`, or set grace to 40 s.

**M5. The browser SDK chunk is about 141 KB gzip because of the namespace import.** Location: `browser.ts:1`, `admin/src/error-tracking.ts:8`. `import * as Sentry` / `await import('@sentry/browser')` keeps the whole namespace, including replay, replay-canvas and feedback. Measured: client chunk 418 KB / 141 KB gzip, admin `prod-*.js` 424 KB / 143 KB gzip. It only loads when a DSN is set, but then it loads on every public page view, which hurts mobile Lighthouse. Fix: named imports `{ init, captureException, flush }` passed as the SDK object, and in admin a small local module that is imported lazily. Expect roughly 25-35 KB gzip.

## Minor
- **m1. A DSN can inject a directive into the CSP.** Location: `error-tracking.ts:89-96`. `new URL()` accepts `;`, `,` and `'` in the host: `https://k@x.test;script-src*/1` gives origin `https://x.test;script-src*`, which `connect-src` would include. The env is operator-controlled, so the risk is low. Fix: also require `/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i` or `[ipv6]`, and add the case to the CSP test.
- **m2. The configured stale threshold never takes effect at default settings.** The beat key's TTL is 3 × 10 s = 30 s, so the key expires before `WORKER_HEARTBEAT_STALE_SECONDS=60` is reached. Nothing checks that stale > interval either. Fix: document it, or make the TTL max(3 × interval, stale).
- **m3. The admin 503 sends a Sentry event on every card fetch.** `/admin/job-health` throws `ServiceUnavailableException`, and the filter reports anything ≥ 500. During a Redis outage that is one event per card fetch (3 retries × admins × focus). Consider skipping deliberate 503 codes (`QUEUES_UNAVAILABLE`), as the filter already does for DB_BUSY.
- **m4. Admin errors cannot be told apart by environment.** Admin uses `environment: import.meta.env.MODE`, which is always `production`, so staging and production look the same. The entrypoint could write `APP_ENV`.
- **m5. Caught errors no longer reach the console.** `onCaughtError` replaces React's default console report, so caught errors are silent in dev. Add `console.error(error)` as `onUncaughtError` does.
- **m6. A burst of final job failures uploads one event each.** For example, the client is down and 500 revalidate jobs fail. Fingerprinting groups them, but each is still sent. Throttle per queue + type, as the `error` events already are.
- **m7. API and worker load the SDK even when tracking is off.** Both import `@sentry/node` statically: about 650 ms of cold import plus RSS with the DSN off. A lazy `import()` inside `init*ErrorTracking`, as the client does, would avoid it.
- **m8. The client server-hook e2e never goes through the real Next server.** It calls `register`/`onRequestError` directly in the Playwright process, so the real Next wiring of `instrumentation.ts` is only covered by the build. Acceptable.
- **m9. Admin config can break if the DSN contains a newline.** `json_escape` does not escape newlines (an existing pattern). A DSN with a newline breaks `/config.json` for the whole SPA. There is no script-injection path, because the file is parsed with `res.json()`.

## Checked and fine
- **Scrubber is an allowlist.** Message, logentry, request, user, breadcrumbs, extra, contexts, vars, pre/post context, abs_path and transaction are all dropped. `server_name` is limited to service names. Tags are limited to 5 keys and a safe value regex. `fingerprint` is filtered. The test has a negative control. Envelope headers carried only event_id, sent_at and sdk (probe).
- **DSN off.** `createErrorReporter` does nothing before `init`. Client `instrumentation` checks `NEXT_RUNTIME` and the DSN before any `import()`. The client layout renders `ErrorTrackingInit` only when a valid DSN is set, and `error.tsx` goes through the no-op holder. Admin checks the origin before the dynamic import. The entrypoint writes the key only when `ERROR_TRACKING_BROWSER_DSN` is set, and never copies the server DSN (tested).
- **`/admin/job-health`.** Gated by `queues.read`, which is ADMIN-only per `permissions.test.ts:29`. Returns 403 for an operator and 401 when signed out. Returns only `{name, failed, waiting}` and `{status, lastBeatAt}`, and the e2e checks the body contains no sentinel and no job name. Reachable through admin nginx `/api/v1/admin/`.
- **`/health/jobs`.** `@Public` but blocked by admin nginx `location /api/ { return 404; }`. Returns only status and reasons. Sets 503 through `res.status`, so the error filter is not triggered.
- **Readiness `worker` check.** Only ever `degraded`.
- **Worker `/health`.** Returns 503 only after Redis has been not-ready for more than 30 s, tracked from `close` to `ready`. Internal port only. A failure while building the state returns 503.
- **`stopAll`.** Runs stops in parallel with allSettled and a deadline timer that is cleared. A re-entry guard is in place. Exit code is 1 when a stop failed or is still pending. Docker CMD is exec form, so node receives SIGTERM.
- **Lockfile.** Only the Sentry tree changed. lighthouse 13.6.0 (a dev dependency of the client) now resolves `@sentry/node` 11.13.0 instead of 11.14.0. Lighthouse only uses Sentry when `--enable-error-reporting` is passed, which defaults to off. Negligible risk. `web-vitals` arrives with `@sentry/browser-utils`.
- **`traceLifecycle: 'static'`.** Harmless as written. It becomes unnecessary once I1 is fixed.
- **Sizes.** All files < 200 lines (largest: `docker-compose.yml` 188, `menu-groups.ts` 165, `error-tracking.ts` 158).
- **Tests are real.** Local collectors, real Redis with owned prefixes that are obliterated afterwards, real Nest app.

## Recommended actions
1. In `errorTrackingOptions`, drop `tracesSampleRate`, `traceLifecycle` and `beforeSendTransaction`, and add `tracePropagationTargets: []` (I1, I2). Add a server-only `onUnhandledRejectionIntegration({ mode: 'strict' })` (I4).
2. In the browser inits, filter out `BrowserSession` and use named imports (I3, M5).
3. Fix the scrubber's chain order and add a cause-chain unit case (M1).
4. Use ZCOUNT for the in-window failed count (M2).
5. In shutdown, disconnect Redis before Prisma when a stop is pending, and lower the deadline to 20 s (M3, M4).
6. Tighten the CSP origin validation (m1).

## Unresolved questions
- I1-I4 change shared options that the plan text fixed (`tracesSampleRate: 0`). Does the lead accept the deviation?
- Should the uptime monitor also alert on `/health/ready` `degraded`, or only on `/health/jobs`?

**Status:** DONE_WITH_CONCERNS
**Summary:** P12 is safe to commit. With no DSN the code behaves exactly as before, every listed suite and both no-DSN builds pass, and the scrubber, auth and health contracts hold. Four DSN-on problems were confirmed with probes, along with five medium issues.
**Concerns/Blockers:** Fix I1-I4 before any DSN is set. M2 (Redis load) and M3 (shutdown marks interrupted jobs failed) are worth fixing in this phase.
