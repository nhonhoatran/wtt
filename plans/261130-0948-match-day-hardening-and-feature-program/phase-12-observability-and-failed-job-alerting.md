# Phase 12 — Observability and failed-job alerting (Group D)

**Status: completed (405bb52)** · reports: `fullstack-developer-261130-p12-observability.md`, `code-reviewer-261130-p12-observability.md` (8/10), `ui-verify-261130-p12-jobs-card.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-12-observability-and-failed-job-alerting.md`
Blocked by: P03 (worker `main.ts`, env schema, filter, `.env.example`), P06 (queue handles, readiness file), group C done. Parallel with P10, P11.
<!-- Updated: Validation Session 1 - uptime monitor on the internal network; card title per checklist; DSN provider (sentry.io or GlitchTip) chosen by the owner later, SDK off without DSN (lead) -->

## Context Links
- Audit B-F12; plan default "Sentry-compatible, off unless a DSN is set"; checklist `ui-consistency-checklist.md` Adj-1 + Q3 (card shown with 0)
- Privacy rules: `docs/code-standards.md` §Song ngữ, SEO và log; `apps/api/src/common/logger/{logger.module.ts, logger-privacy.test.ts}`; `packages/shared/src/safe-error-summary.ts`
- Worker `apps/worker/src/{main.ts:21-61, worker-health-server.ts}`; API `modules/health/*`, `modules/queue/bull-board-mount.ts:44-56`; client CSP `apps/client/src/lib/content-security-policy.ts:33`
- SDK check 2026-11-30 (context7 NestJS recipe, docs.sentry.io, `pnpm view`): JS SDK 11.x; `@sentry/nestjs` peers Nest ^12; Node ESM auto-instrumentation needs `--import`, error capture works once `init` runs; `@sentry/nextjs` reads the browser DSN at **build** time (`NEXT_PUBLIC_*`) and needs `withSentryConfig` (build plugin). `@sentry/node-core` stopped at v10.

## Overview
Priority P2 · pending · effort L (~3 d; run as 3 sequential slices A→B→C in one agent). A error tracking (4 runtimes); B worker health, heartbeat, shutdown; C job alerting endpoint + admin card.

## Key Insights / decisions
- Errors only: `@sentry/node` (api, worker, client server) + `@sentry/browser` (client browser lazy chunk, admin). Same version for both; pin the newest release ≥ 14 days old at execution (planning value `11.13.0`, 2026-11-16, MIT). Not `@sentry/nestjs`/`@sentry/nextjs`: their value is tracing + build plugin; the client must take env at runtime (Docker build has no env) and our catch-all filter already sees every error. No tracing, replay, profiling, source-map upload.
- Messages/stacks may hold PII (logger rule): events keep exception type + safe code + frames (file, function, line), drop message text, request, user, breadcrumbs, extra, local vars, source lines.
- Admin nginx sets **no CSP** (`docker/admin-security-headers.conf`) → no admin CSP change (audit assumption corrected). Client CSP needs the DSN origin in `connect-src`.
- No failed-jobs endpoint exists (checklist blocking item 2) → this phase adds it. `BullBoardQueues` (global, one handle per `QueueName`) is the count source; re-read it after P06.
- Docker default stop timeout is 10 s (no `stop_grace_period` in `docker-compose.yml`) → add `stop_grace_period: 30s` to worker, deadline 25 s.
- `/health/*` is not reachable from the admin domain (nginx `location /api/ { return 404; }`, CI asserts it) → the uptime monitor runs on the internal network (Q1).

## Requirements
- F: DSN unset → no SDK init, no network call, no browser chunk. DSN set → unhandled + 5xx (api), worker errors + final job failures, Next request errors + browser errors, admin browser errors reach the collector scrubbed.
- F: worker `/health` real status (redis status, heartbeat, last completed/failed per queue, revalidate waiting), 503 when Redis not ready > 30 s; heartbeat key with TTL; parallel shutdown with deadline.
- F: `GET /health/jobs` 200 `{status:'ok'}` / 503 `{status:'alert', reasons}` (no counts); `/health/ready` gets `worker` check, `degraded` only; `GET /admin/job-health` (queues.read, ADMIN) per-queue `{name, failed, waiting}` + worker beat, no job data; dashboard card.
- NF: env-driven thresholds; < 200 lines per file; ui-consistency Adj-1 before the card, verifying after.

## Architecture
```ts
// packages/shared/src/error-tracking.ts (SDK-free; reused by all runtimes)
export function scrubErrorEvent<E extends object>(event: E, hint?: { originalException?: unknown }): E;
export function errorTrackingOptions(o: { dsn: string; environment: string; service: 'api'|'worker'|'client'|'client-browser'|'admin' }):
  { dsn; environment; sendDefaultPii: false; maxBreadcrumbs: 0; tracesSampleRate: 0; serverName: string; initialScope; beforeSend; beforeSendTransaction: () => null };
export function createErrorReporter(sdk: { init(o: object): void; captureException(e: unknown, c?: object): unknown; flush(ms: number): Promise<boolean> }):
  { init(o): void; report(error: unknown, tags?: Record<string, string>): void /* no-op until init */; flush(ms): Promise<boolean> };
// packages/shared/src/worker-heartbeat.ts
export const workerHeartbeatKey = (prefix: string) => `${prefix}:worker-heartbeat`; // value JSON { at, startedAt, redis }, PX = 3 × interval
```
Env (new, optional): api+worker+client `ERROR_TRACKING_DSN`; client `ERROR_TRACKING_BROWSER_DSN` (layout prop + CSP), admin `ERROR_TRACKING_BROWSER_DSN` → `/config.json` key `ERROR_TRACKING_DSN`; api `JOB_ALERT_WINDOW_MINUTES` 15, `JOB_ALERT_FAILED_THRESHOLD` 10, `JOB_ALERT_REVALIDATE_BACKLOG` 500, `WORKER_HEARTBEAT_STALE_SECONDS` 60; worker `WORKER_HEARTBEAT_INTERVAL_SECONDS` 10, `WORKER_SHUTDOWN_DEADLINE_MS` 25000.
Alert reasons: `WORKER_STALE` (no beat within stale seconds), `FAILED_JOBS` (failed jobs finished inside the window ≥ threshold, newest ≤ 200 scanned per queue), `REVALIDATE_BACKLOG` (waiting ≥ backlog). Result cached 5 s in-process.

## Related Code Files
- Shared: create `packages/shared/src/{error-tracking.ts, error-tracking.test.ts, worker-heartbeat.ts}`; modify `index.ts`
- API: modify `src/main.ts`, `src/common/filters/http-exception.filter.ts` (report ≥ 500 with route template), `src/common/config/env-schema.ts`, `src/modules/health/{health.module.ts, readiness-checks.service.ts}`, `test/health.e2e-spec.ts` (asserts the exact check keys at `:27` → add `worker`; the spec writes its own beat under an owned prefix so it stays `ready`), `package.json`; create `src/common/error-tracking/api-error-tracking.ts`, `src/modules/health/{job-health.service.ts, health-jobs.controller.ts, admin-job-health.controller.ts}`, `test/{job-health.e2e-spec.ts, error-tracking.e2e-spec.ts}`
- Worker: modify `src/{main.ts, worker-env.ts, worker-health-server.ts, worker-health-server.test.ts, media-worker.ts, import-worker.ts, revalidate-worker.ts, ranking-worker.ts, publishing-worker.ts, public-mail-worker.ts}` (one `activity.watch(worker)` each), `package.json`; create `src/{worker-activity.ts, worker-heartbeat.ts, worker-shutdown.ts, worker-error-tracking.ts}` + tests `worker-{activity,heartbeat,shutdown}.test.ts`
- Client: modify `src/app/[locale]/{layout.tsx, error.tsx}`, `src/lib/{server-env.ts, content-security-policy.ts}`, `next.config.ts` (`serverExternalPackages: ['@sentry/node']`), `tests/unit/content-security-policy.test.ts`, `package.json`; create `src/instrumentation.ts`, `src/lib/error-tracking/{server.ts, browser.ts}`, `src/components/layout/error-tracking-init.tsx`, `tests/e2e/error-tracking.spec.ts`
- Admin: modify `src/{main.tsx, runtime-config.ts}`, `src/pages/dashboard/{dashboard-page.tsx, online-requests-card.tsx}`, `src/layout/menu-groups.ts` (export `QUEUE_DASHBOARD_PATH`), `test/admin-entrypoint.test.mjs`, `package.json`; create `src/error-tracking.ts`, `src/pages/dashboard/{failed-jobs-card.tsx, count-row.tsx, job-queue-labels.ts}`, `test/browser/failed-jobs-card.browser.mjs`
- Infra: `docker/admin-entrypoint.sh`, `docker-compose.yml` (passthrough + worker `stop_grace_period`), `.env.example`, `pnpm-lock.yaml`
- Must not touch: `modules/queue/**` and producer files (P06), `match-write-runner.ts` (P07), results/event-hub files (P10/P11), `.env`, `test-results/**/test.env`.

## Implementation Steps
1. (A) Shared scrubber/options/reporter + tests. Add the two SDKs (`pnpm --filter <app> add @sentry/node@<v>` / `@sentry/browser@<v>`, exact versions); review lockfile diff.
2. (A) API: init in `main.ts` right after `loadApiEnv()`; filter reports ≥ 500 (tags `route` template only). Worker: init after env; reporter used by activity. Client: `instrumentation.ts` `register()` (nodejs runtime + DSN) and `onRequestError` → report with `routePath`/`routeType`; layout passes browser DSN to `ErrorTrackingInit` (`'use client'`, dynamic `import()` only when set); `error.tsx` reports; CSP adds the DSN origin. Admin: `main.tsx` React 19 `createRoot(root, { onUncaughtError, onCaughtError })` → report; lazy init when config has the key; entrypoint writes the key only when set.
3. (B) Worker: `worker-activity.ts` (completed/failed timestamps per `worker.name`; reports final failures `attemptsMade >= opts.attempts` or `UnrecoverableError`, and `error` events); heartbeat loop; `stopAll(stops, deadline)` with `Promise.allSettled` + timer, Redis `quit` or `disconnect` after deadline; health state from activity + `redis.status` + revalidate waiting count; 503 when down.
4. (C) API `JobHealthService` (counts via `BullBoardQueues`, beat via `REDIS_CONNECTION`), two controllers, readiness `worker` check; env thresholds.
5. (C) Admin card per checklist Adj-1: `Card` title 'Hàng đợi xử lý', right column after `OnlineRequestsCard`, before activity; gate `useCan({ resource: 'queues', action: 'read' })`; `Skeleton active paragraph={{ rows: 1 }}`; failure 'Không tải được hàng đợi xử lý.'; `refetchOnWindowFocus: true`; rows via extracted `CountRow` (Tag gold "{n} lỗi"), zero shown as "0 lỗi"; `extra` 'Xem tất cả' → `QUEUE_DASHBOARD_PATH` (plain `<a>`, outside the SPA).
6. Compose/env passthrough; run checks; hand docs content (env table, runbook "worker unhealthy", monitor URL) to docs-manager.

## Tests
- Unit (vitest, shared) scrubber: negative control first (unscrubbed event contains sentinel email/token/IP/URL), then scrubbed has none; type + safe code + frames kept — **fails on HEAD**.
- Integration (vitest, api, real `@sentry/node` → local `http.createServer` collector, DSN `http://public@127.0.0.1:<port>/1`) `error-tracking.e2e-spec.ts`: filter on a thrown `Error('person@example.test')` → one envelope, no sentinel, type present; DSN unset → no request.
- API e2e (real Redis, owned prefix `kamito-tt:test:job-health-<uuid>`, obliterate after) `job-health.e2e-spec.ts`: no beat → `/health/jobs` 503 `WORKER_STALE`, `/health/ready` worker `degraded` (HTTP 200 if others up); beat set → 200; a job failed by a test `Worker` on `maintenance` + threshold 1 → 503 `FAILED_JOBS`; `/admin/job-health` ADMIN 200 with `failed ≥ 1`, operator 403, body without job data — **fails on HEAD** (routes absent). `permission-coverage` green.
- Worker unit/integration: `worker-shutdown.test.ts` (hanging stop → returns by deadline with its name); `worker-activity.test.ts` (event source double; final failure reported once, retried attempt not); `worker-heartbeat.test.ts` (real Redis, owned prefix: key + TTL, stops refreshing); `worker-health-server.test.ts` 503 when down — **fails on HEAD** (always 200).
- Client: CSP unit (origin added only when set, invalid DSN ignored); `error-tracking.spec.ts` skipped unless `E2E_ERROR_TRACKING=1`: local collector, page error → scrubbed envelope; DSN unset → no third-party request.
- Admin: `admin-entrypoint.test.mjs` (key only when set); `failed-jobs-card.browser.mjs` (0 shown, counts, operator hidden, failure text) at 390/1440.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
pnpm --filter @kamito/shared test && pnpm --filter @kamito/worker test && pnpm --filter @kamito/worker typecheck
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/job-health.e2e-spec.ts test/error-tracking.e2e-spec.ts test/health.e2e-spec.ts test/permission-coverage.e2e-spec.ts src/common/logger/logger-privacy.test.ts
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test && pnpm --filter @kamito/client build
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/failed-jobs-card.browser.mjs
E2E_ERROR_TRACKING=1 ERROR_TRACKING_BROWSER_DSN=http://public@127.0.0.1:47811/1 E2E_NEXT_MODE=start E2E_API_MODE=dist CI=1 \
  pnpm --filter @kamito/client test:e2e error-tracking.spec.ts --project=desktop   # spec listens on 47811
```
(Dev worker stopped; `NODE_ENV=test`. Also run `test/bull-board-access.e2e-spec.ts` if P06 changed the queue handles.)

## Todo List
- [x] A: shared + 4 runtimes + CSP + entrypoint
- [x] B: activity, heartbeat, health 503, shutdown deadline
- [x] C: job health service, 2 routes, readiness check, card
- [x] Env/compose/lockfile; docs handoff

Sync notes: no DSN in this phase, so DSN-on behaviour is unverified by a live collector (success criterion "5 sources arrive, no PII" not run). Reviewer I1–I4 (tracing options, tracePropagationTargets, strict unhandled rejection, BrowserSession) are fixed in code (`packages/shared/src/error-tracking.ts`) but no report records it; re-check before setting a DSN. M2 (ZCOUNT) and M3 (shutdown order) also show in code. Compose validated by gate (`docker compose config` rc 0, syntax only).

## Success Criteria
With DSN unset: identical behaviour, Lighthouse/first-load JS unchanged (± 1 KB). With a local collector: events from all 5 sources arrive with no PII sentinel. `docker stop worker` exits < 30 s. Monitor sees 503 within one poll after a stale beat or failure burst.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| `@sentry/node` bundling inside Next server | M×M | `serverExternalPackages`; `next build` + standalone run in checks; fallback: init only in API/worker |
| Event flood from repeated job failures | M×L | Final failures only; SDK rate limits; fingerprint by queue + type |
| PII via messages/URLs | M×H | Scrubber negative control; message dropped; route templates only |
| Shared test Redis noise | M×M | Owned prefix per e2e run, obliterated after |

## Security Considerations
DSNs are public keys, not secrets, but still env-only. Health/job routes expose no payloads; admin route ADMIN-only; `/health/jobs` internal network only.

## Next Steps
W8 may add release tagging/source maps. Docs (after D): deployment-guide env table + health/monitor runbook, system-architecture health section. Rollback: unset DSNs (instant), revert commit for code.

## Unresolved questions
1. Uptime monitor location: internal network (default) or expose `/api/v1/health/jobs` on the admin domain (needs nginx + CI smoke change)?
2. Card title: reuse 'Hàng đợi xử lý' (default) or new 'Tác vụ nền lỗi'?
3. Hosted sentry.io vs self-hosted GlitchTip (owner/infra decision; code is the same).
