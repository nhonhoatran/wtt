# P12 Observability and failed-job alerting - implementation report

Worktree `F:\wtt-wt\p12` (branch w1/p12-observability, base 1e49206). Nothing committed. Test target printed first: `localhost:5433/kamito_tt_w1p12_test`, Redis db 12, NODE_ENV=test.

## SDK
`@sentry/node@11.13.0` (api, worker, client server), `@sentry/browser@11.13.0` (client lazy chunk, admin). Exact pins; 11.13.0 released 2026-11-16 (14 days old). Lockfile: +127/-29 lines. Side effect: the only other `@sentry/node` in the lock (lighthouse transitive, 11.14.0) now resolves to 11.13.0, so the lock has one version.

## Slices
- A error tracking: shared `error-tracking.ts` (allowlist scrubber, options, reporter, DSN-origin helper). API `main.ts` init + filter reports >= 500 (not DB_BUSY) with route template tag. Worker init. Client `instrumentation.ts` (register + onRequestError), browser chunk via `ErrorTrackingInit` (dynamic import only when DSN valid), `error.tsx` reports through a tiny holder (no chunk load while off), CSP `connect-src` adds DSN origin, `serverExternalPackages`. Admin `error-tracking.ts`, React 19 `onUncaughtError/onCaughtError`, entrypoint writes `ERROR_TRACKING_DSN` only when `ERROR_TRACKING_BROWSER_DSN` set.
- B worker: `worker-activity` (last completed/failed per queue; final failures + `UnrecoverableError` reported once; `error` events throttled 60 s/queue), `worker-heartbeat` (key `<prefix>:worker-heartbeat`, PX 3x interval, skips while Redis not ready so the key expires), `/health` real state (503 when Redis not ready > 30 s), `worker-shutdown.stopAll` (parallel, allSettled, deadline). P03 N9 done in `main.ts`: all workers stop even if one fails/hangs, then single prisma disconnect and single redis quit (disconnect if a stop is still pending), re-entry guarded, exit 1 on failed/pending stops. Compose `stop_grace_period: 30s`, deadline 25 s.
- C API: `JobHealthService` (5 s cache, `clearCache()` for tests), `GET /health/jobs` (200 ok / 503 alert + reasons, no counts), `GET /admin/job-health` (queues.read, `{queues:[{name,failed,waiting}], worker:{status,lastBeatAt}}`), readiness `worker` check (`degraded` only). Admin `FailedJobsCard` + `CountRow` extraction + `job-queue-labels` + `QUEUE_DASHBOARD_PATH` export.

## Diff stat
37 tracked files changed, +457/-97 (incl. lockfile), plus 26 new files (all under the P12 file list). All touched code files < 200 lines (largest: menu-groups.ts 165, error-tracking.ts 158).

## Tests: before -> after
| Suite | Before | After |
|---|---|---|
| shared vitest | 162 | 170 (+8 error-tracking) |
| worker vitest | 95 | 109 (+14: shutdown 3, activity 5, heartbeat 2, health-server +4 incl. createHealthState) |
| client vitest | 299 | 301 (+2 CSP) |
| admin node:test | 141 | 142 (+1 entrypoint) |
| api (targeted) | - | error-tracking e2e 3, job-health e2e 5 new; health e2e keys now include `worker`; run set of 8 files / 56 tests green |
| admin browser failed-jobs-card | - | 8 (4 cases x 390/1440) green |
| client e2e error-tracking.spec | - | with DSN: 2 pass (browser scrubbed envelope, server hook); without DSN: 1 pass (no third-party request, CSP `connect-src 'self'`) |

Must-fail-before: shared scrubber test fails without the module (import error), and the first run caught a real leak (`server_name` carrying an IP) before the fix. Worker health test run against HEAD `worker-health-server.ts`: 4 failures (200 instead of 503, `createHealthState` missing). API job-health routes are absent on HEAD (404; spec imports the absent service). Not separately re-run against HEAD for API.

## Checks
- Typecheck + lint clean: shared (typecheck), api, worker, client, admin.
- `permission-coverage`, `bull-board-access`, `logger-privacy`, filter unit tests green.
- Client `next build` and admin `vite build` succeed with no DSN set. Browser SDK is a dynamic-import chunk, never in first load; first-load JS not measured numerically (Next 16 prints no sizes).
- Root `scripts/**/*.test.mjs` green (18 pass, 1 skipped).
- E2E stack ran on ports 3110/3111/3112 (not defaults) to avoid collisions with parallel worktrees.
- Docker not available here: `docker compose config` not validated (edits are plain env/`stop_grace_period` lines).

## Privacy
Scrubber is an allowlist: type via `safeErrorSummary` (same set as the loggers), safe code as `value`, frames (path without host/query, function, line, col), mechanism type/handled, tags `service|route|route_type|queue|job` only when they look like templates (no `@ ? = &`), `server_name` only if a known service name. Dropped: messages, request, user, breadcrumbs, extra, contexts, vars, source lines. Negative control in the test, plus real-SDK collector tests for API, client server hook and browser.

## Deviations / decisions
1. Added `traceLifecycle: 'static'` to the shared options: SDK 11 default ignores `beforeSendTransaction` and logs a warning. Behavior unchanged (tracesSampleRate 0).
2. FAILED_JOBS scans newest 200 per queue with `getFailed` (as planned); alert sums failed-in-window across queues vs threshold.
3. Heartbeat is not written while the worker's Redis is not ready (key expiry is the signal); `redis` field in the value is therefore always `ready`.
4. Card adds one line "Tiến trình nền không phản hồi." (secondary text) when the worker beat is stale, and queue rows link to the bull-board path with a plain anchor via `CountRow` `href`. Not in checklist Adj-1 literally; lead to confirm in ui-consistency verifying. Queue labels (7 Vietnamese names) are new copy.
5. `/admin/job-health` answers 503 `QUEUES_UNAVAILABLE` if queue reads fail; `/health/jobs` maps unreadable queues to `WORKER_STALE`.
6. Card failure text appears after react-query's default 3 retries (~7 s), same as other dashboard cards; the browser test waits for it.
7. Worker `/health` now also exposes `queues`, `heartbeatAt`, `revalidateWaiting`, `redis` (internal port only).
8. `.env.example` entries added to the "Error tracking and job alerts" section; compose passthrough for api/worker/client/admin.

## Docs handoff (for docs-manager)
Env table: `ERROR_TRACKING_DSN` (api, worker, client server), `ERROR_TRACKING_BROWSER_DSN` (client browser + CSP, admin via /config.json key `ERROR_TRACKING_DSN`), `JOB_ALERT_WINDOW_MINUTES` 15, `JOB_ALERT_FAILED_THRESHOLD` 10, `JOB_ALERT_REVALIDATE_BACKLOG` 500, `WORKER_HEARTBEAT_STALE_SECONDS` 60, `WORKER_HEARTBEAT_INTERVAL_SECONDS` 10, `WORKER_SHUTDOWN_DEADLINE_MS` 25000. Monitor URL (internal network): `http://api:3000/api/v1/health/jobs`; worker `http://worker:3010/health`. Runbook "worker unhealthy": check `/health` redis/queues, heartbeat key, Redis availability, then `docker logs`. Rollback: unset DSNs.

## Open issues / unresolved
- Provider (sentry.io vs GlitchTip) and DSN values: owner decision, code is the same.
- No numeric first-load JS / Lighthouse comparison done.
- Docker compose syntax unverified locally.
- Browser test screenshots in `apps/admin/test-results/failed-jobs-card/` (gitignored) for the lead's ui-consistency pass.

**Status:** DONE_WITH_CONCERNS
**Summary:** All three slices implemented and green (shared/worker/client/admin unit, api e2e, admin browser, client e2e with and without DSN, builds, lint, typecheck); P03 N9 shutdown fixed; no commit.
**Concerns/Blockers:** UI extras in deviation 4 need ui-consistency confirmation; compose file not validated with docker; API must-fail-before shown by absence of routes only.
