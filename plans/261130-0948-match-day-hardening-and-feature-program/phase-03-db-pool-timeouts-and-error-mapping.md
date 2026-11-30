# Phase 03 — DB pool, timeouts and error mapping (Group A)

**Status: completed (d53e579)** · reports: `fullstack-developer-261130-p03-db-pool.md`, `code-reviewer-261130-p03-db-pool.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-03-db-pool-timeouts-and-error-mapping.md`
Blocked by: none. Parallel with: P01, P02. Unblocks: P07 (Group C) and P12 (Group D).
<!-- Updated: Validation Session 1 - prod pooler/replicas unknown → safe env-tunable defaults (user); statement_timeout deferred until after the W3 k6 run (lead) -->

## Related Code Files (file ownership, this phase only)
- **Modify:**
  - DB/env: `packages/db/src/prisma-client-factory.ts`, `packages/shared/src/index.ts`, `apps/api/src/common/config/env-schema.ts`, `apps/api/src/modules/prisma/prisma.service.ts`
  - Filter/settings: `apps/api/src/common/filters/{http-exception.filter.ts,http-exception.filter.test.ts}`, `apps/api/src/modules/settings/app-settings.service.ts`, `apps/api/src/modules/public-events/public-site.query.ts`
  - Worker: `apps/worker/src/{main.ts,worker-env.ts,worker-env.test.ts}`, `apps/worker/src/{import,media,public-mail,publishing,ranking}-worker.ts`
  - Config: `.env.example`, `docker-compose.yml`
- **Create:** `packages/shared/src/{db-pool-env.ts,db-pool-env.test.ts}`, `apps/api/src/common/filters/{db-error-map.ts,db-error-map.test.ts}`, `apps/api/test/{db-pool-and-error-mapping,app-settings-get-many}.e2e-spec.ts`
- **Delete:** none. `content-errors.interceptor.ts` stays (see Key Insights).
- **Must not touch:** content module; `scheduling/auto-schedule-conflict.ts` (keeps importing `isRetryableDbConflict` from the filter); `apps/api/src/cli/create-admin.ts`, seeds and test-only clients (they keep pg defaults); worker processors; `docs/**`, `.env`, `test-results/**`.

## Context Links
- Audit B-F2, B-F9.
- Clients: `prisma-client-factory.ts:9-14` (`new PrismaPg({ connectionString })` only), `prisma.service.ts:9`. Worker clients at `import-worker.ts:21`, `media-worker.ts:31`, `public-mail-worker.ts:39`, `publishing-worker.ts:15`, `ranking-worker.ts:16`; the start functions are called only from `main.ts:37-42`.
- Errors and settings: `http-exception.filter.ts:37-55`; `auto-schedule-conflict.ts:3-8` (P2010 + `driverAdapterError.cause` is handled only there); `public-site.query.ts:18-34` (15 single-row reads); `app-settings.service.ts:27-32`.
- Env and compose: `env-validation.ts:23` (`parseEnv` drops `''` → default applies); `docker-compose.yml:1-2` (Dokploy needs every variable listed), `:44-63` api, `:79-103` worker.
- **Probe 2026-11-30** (read-only, `kamito_tt_phase12_test`; Prisma 7.10.1, adapter-pg 7.10.1, pg 8.23.1):

| Situation | What is thrown |
|---|---|
| pg-pool connect timeout (raw and model queries) | plain `Error('timeout exceeded when trying to connect')`, no code; P2024 never appears with the adapter |
| `$transaction` maxWait exceeded / interactive tx expired | `P2028` ("Unable to start a transaction…" / meta `{operation, timeout, timeTaken}`) |
| lock_timeout on raw SQL (row locks and advisory locks) / on a model write | `P2010` / `P2039`, both with `meta.driverAdapterError.cause.originalCode = '55P03'` |
| statement_timeout | `P2010`, originalCode `57014` |
| idle_in_transaction kill | plain Error "…not queryable"; the pool recovers |
| startup params `lock_timeout`, `idle_in_transaction_session_timeout` | applied (`current_setting` → `1234ms`, `200ms`) |

## Overview
Priority P1. Status: completed. Effort: M (~1 d). Env-tunable pool and session timeouts in the one client factory; a global fallback mapping DB errors to retryable 409/503 (and 404/409 for Prisma codes); `/site` settings in one query; one shared Prisma client in the worker.

## Key Insights
- **Defaults** (production pooler and replica count unknown; plan Q3). Everything is env-tunable:

| Service | max | connect | idle | lock | idle-in-tx | statement |
|---|---|---|---|---|---|---|
| API | 10 (same size; fails fast instead of waiting forever) | 5 s | 10 s | 10 s | 60 s | off |
| Worker (one client) | 8 (= DB-using concurrency 2+1+1+2+2) | 30 s | 10 s | off | off | off |

  Budget: 2 API replicas × 10 + 8 + migrate ≈ 30, under Postgres' default 100.
- **Worker timeouts stay off:** jobs keep their own 60-120 s tx bounds and retries, and import commit has 1 attempt (`import-queue.ts:45`).
- **`statement_timeout` stays off:** sitemap and export scans, and unknown production sizes. `lock_timeout` already bounds lock waits, including the server-side wait Prisma abandons.
- **0 = parameter not sent** (PgBouncer-safe). PgBouncer in transaction mode rejects unknown startup parameters unless `ignore_startup_parameters` lists them, and then it drops them. Behind PgBouncer: set the three timeouts to 0 and use `ALTER ROLE <app> SET lock_timeout='10s'` (and the same for `idle_in_transaction_session_timeout`), or SET LOCAL in P07's runner.
- **`application_name`** = `kamito-api` / `kamito-worker`, for `pg_stat_activity` triage.
- **Fallback scope:** it only sees non-HttpException errors, so module mappers keep priority. It also closes a gap: today `isRetryableDbConflict` misses P2010/P2039 with originalCode `40001`.
- **Correction to the audit:** `content-errors.interceptor.ts` is not fully covered. Its P2002 → `SLUG_TAKEN` + `fields.slug` (Refine shows it inline), and its P2003 → 422 `INVALID_REFERENCE` (vanished media or event), where the fallback says 409 `IN_USE`. Keep it.
- **Compose:** `DB_POOL_MAX: ${API_DB_POOL_MAX:-}` → empty → dropped → the code default applies. Defaults live in one place.

## Requirements
Functional
- **Env (both services):** `DB_POOL_MAX` (int 1-100), `DB_POOL_CONNECT_TIMEOUT_MS` (≥ 100), `DB_POOL_IDLE_TIMEOUT_MS`, `DB_LOCK_TIMEOUT_MS`, `DB_IDLE_IN_TX_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS` (≥ 0; 0 = off). Compose maps `API_DB_*` and `WORKER_DB_*` to them.
- **Error map** (in `toErrorBody`, non-HttpException errors only):

| Detected | HTTP | code | message |
|---|---|---|---|
| P2034; SQLSTATE 40P01/40001 (`cause.originalCode`, `meta.code`, `code`); "deadlock detected" | 409 | `CONCURRENT_UPDATE_RETRY` | existing text |
| SQLSTATE 55P03 / 57014 | 409 | `CONCURRENT_UPDATE_RETRY` | Dữ liệu đang được thao tác khác giữ. Thử lại sau giây lát |
| P2028, P2024, Error "timeout exceeded when trying to connect" | 503 + `Retry-After: 2` | `DB_BUSY_RETRY` | Hệ thống đang bận. Thử lại sau vài giây |
| P2025 / P2003 / P2002 | 404 / 409 / 409 | `NOT_FOUND` / `IN_USE` / `DUPLICATE` | Không tìm thấy dữ liệu / Dữ liệu liên quan đã thay đổi hoặc đang được dùng. Tải lại rồi thử lại / Dữ liệu này đã tồn tại |
| other | 500 | `INTERNAL_ERROR` | unchanged |

- **Logging:** mapped errors are logged at `warn` with code + SQLSTATE only; 5xx stay `error`.
- **`AppSettingsService.getMany(defs)`:** a typed tuple from one `findMany`, resolved like `get()`.
- **Worker:** one client from `main.ts`, passed to the 5 start functions, disconnected after all workers close.

Non-functional: no SQL or values in logs; `Retry-After` from the named constant `DB_BUSY_RETRY_AFTER_SECONDS`; files < 200 lines.

## Architecture
```ts
// packages/shared/src/db-pool-env.ts
export interface DbPoolSettings { max: number; connectTimeoutMs: number; idleTimeoutMs: number; lockTimeoutMs: number; idleInTxTimeoutMs: number; statementTimeoutMs: number; applicationName?: string }
export const API_DB_POOL_DEFAULTS = { max: 10, connectTimeoutMs: 5_000, lockTimeoutMs: 10_000, idleInTxTimeoutMs: 60_000 } as const;
export const WORKER_DB_POOL_DEFAULTS = { max: 8, connectTimeoutMs: 30_000, lockTimeoutMs: 0, idleInTxTimeoutMs: 0 } as const;
export const dbPoolEnvShape = (d: DbPoolDefaults) => ({ DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(d.max), /* 5 more */ });
export const dbPoolSettings = (env: DbPoolEnv, applicationName: string): DbPoolSettings => ({ /* map */ });
// packages/db: CreatePrismaClientOptions gains `pool?: DbPoolSettings`
const pgConfig = (connectionString: string, p?: DbPoolSettings) => !p ? { connectionString } : {
  connectionString, max: p.max, connectionTimeoutMillis: p.connectTimeoutMs, idleTimeoutMillis: p.idleTimeoutMs,
  ...(p.lockTimeoutMs > 0 && { lock_timeout: p.lockTimeoutMs }),
  ...(p.idleInTxTimeoutMs > 0 && { idle_in_transaction_session_timeout: p.idleInTxTimeoutMs }),
  ...(p.statementTimeoutMs > 0 && { statement_timeout: p.statementTimeoutMs }),
  ...(p.applicationName && { application_name: p.applicationName }) };
// apps/api/src/common/filters/db-error-map.ts
export const sqlStateOf = (e: unknown): string | undefined => /* cause.originalCode ?? meta.code ?? 5-char SQLSTATE code */;
export function isRetryableDbConflict(e: unknown): boolean;   // moved here; the filter re-exports it
export function mapDbError(e: unknown): { status: number; body: ApiErrorBody; headers?: Record<string, string> } | null;
// filter: toErrorBody → HttpException path unchanged; otherwise mapDbError(e) ?? 500. catch(): res.set(headers) when present.
```

## Implementation Steps
1. **Shared env:** `db-pool-env.ts` + test, exported from `packages/shared/src/index.ts`.
2. **Factory:** `pool` option + `pgConfig`. Callers without `pool` keep pg defaults.
3. **API wiring:** `env-schema.ts` spreads `...dbPoolEnvShape(API_DB_POOL_DEFAULTS)`; `PrismaService` passes `pool: dbPoolSettings(env, 'kamito-api')`.
4. **Worker wiring:** `worker-env.ts` spreads the worker shape. `main.ts` creates one client (`pool: dbPoolSettings(env, 'kamito-worker')`), calls `start*Worker(env, redis, prisma, logger)`, and after every `stop*()` runs `prisma.$disconnect()`. The 5 start functions drop their own `createPrismaClient` / `$disconnect`, including import-worker's error path at `:43`.
5. **Error map:** `db-error-map.ts` per the table. The filter uses it, sets `headers` in `catch()`, warn-logs mapped errors, and still exports `isRetryableDbConflict`.
6. **Settings:** `getMany` added; `public-site.query.ts` `config()` makes one `getMany([...] as const)` call in the same order.
7. **Config files:**
   - `.env.example`: a "Database pool and timeouts" block with the 6 keys empty, the defaults as a comment, and the PgBouncer note.
   - `docker-compose.yml`: api `DB_*: ${API_DB_*:-}`, worker `DB_*: ${WORKER_DB_*:-}` (6 each).
8. **Run on HEAD first:** run the new tests on HEAD and record that the F ones fail.

## Tests (F = must fail on HEAD)
- **Unit `packages/shared/src/db-pool-env.test.ts`** (F, new): API/worker defaults; `''` → default; 0 allowed for timeouts; max 0 / 101 / 1.5 rejected; settings mapping.
- **Unit `apps/api/src/common/filters/db-error-map.test.ts`:**
  - Table-driven over the probe shapes, as real `Prisma.PrismaClientKnownRequestError(…, { code, clientVersion, meta })` instances and the plain pg Errors.
  - F: pool timeout and P2028 → 503 + `Retry-After: 2`; P2010/P2039 + 55P03, 57014, P2010 + 40001 → 409; P2025 → 404; P2003 → 409 `IN_USE`; P2002 → 409 `DUPLICATE`.
  - Pass: HttpException passthrough; plain Error → 500.
- **Unit `http-exception.filter.test.ts`:** F: `catch()` sets `Retry-After` for a DB-busy error (minimal ArgumentsHost/response capture; no DB).
- **E2E `apps/api/test/db-pool-and-error-mapping.e2e-spec.ts`** (real Postgres; every test tx rolls back):
  1. F: `current_setting('lock_timeout'|'idle_in_transaction_session_timeout'|'application_name')` via `kit.prisma` → `10s`, `1min`, `kamito-api` (HEAD: `0`, `0`, empty).
  2. F: a dedicated `createPrismaClient({ connectionString, pool: { max: 1, connectTimeoutMs: 200, lockTimeoutMs: 200, … } })` provokes each case for real and `toErrorBody(error)` maps it: pool timeout while a tx holds the only connection → 503; `maxWait: 100` → 503; an advisory-lock wait and a model `update` on a row locked by another tx → 409. HEAD ignores `pool` → 500 or a test timeout.
- **E2E `apps/api/test/app-settings-get-many.e2e-spec.ts`** (F): `getMany` of the 15 `/site` defs equals 15 `get()` calls; a stored override (written via `update`, restored after) and a missing key resolve correctly; order kept.
- **Unit `apps/worker/src/worker-env.test.ts`:** F: worker DB defaults (max 8, lock 0).
- **Regression:** public-site, settings-replica-consistency, health, cms-resources (interceptor kept), match-concurrency, draw-locks, player-merge-concurrency, group-standings-concurrency, auto-scheduling (lock waits now bounded at 10 s).

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target   # must print localhost:5433/kamito_tt_phase12_test
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm --filter @kamito/db build
pnpm --filter @kamito/shared exec vitest run src/db-pool-env.test.ts
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/common/filters test/db-pool-and-error-mapping.e2e-spec.ts test/app-settings-get-many.e2e-spec.ts test/public-site.e2e-spec.ts test/settings-replica-consistency.e2e-spec.ts test/health.e2e-spec.ts test/cms-resources.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/draw-locks.e2e-spec.ts test/player-merge-concurrency.e2e-spec.ts test/group-standings-concurrency.e2e-spec.ts test/auto-scheduling.e2e-spec.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker lint && pnpm --filter @kamito/worker exec vitest run src/worker-env.test.ts
grep -c "createPrismaClient(" apps/worker/src/*.ts | grep -v ":0"   # only main.ts:1 remains
```
Run with the dev worker stopped. **Worker smoke** (separately, never while API e2e runs): `pnpm --filter @kamito/worker dev` with the test env sourced; after "worker started", `psql "$DATABASE_URL" -c "SELECT application_name, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1"` → `kamito-worker` ≤ 8; then stop it.

## Todo List
- [x] F tests fail on HEAD (recorded in fullstack report, "Before" run)
- [x] Shared env + factory pool; API and worker wiring (one worker client)
- [x] Error map + filter header; getMany + /site
- [x] .env.example + compose; tests + smoke green (worker started, /health ok; pg_stat connection count NOT observed, psql absent)

Sync notes: success criterion "worker holds ≤ 8 connections" unverified by observation (config-enforced, unit-tested). Test env `QUEUE_PREFIX=kamito-tt:test-w1p03` fails `isQueuePrefixValid`; implementer overrode per command, env file not edited (owner to fix). Code review M: `ConfirmActionButton` shows "in use" for non-delete actions on FK race, fix before first staging deploy.

## Success Criteria
- App sessions show `lock_timeout=10s`, `idle_in_transaction_session_timeout=1min` and `application_name=kamito-api`.
- Pool exhaustion and expired transactions → 503 `DB_BUSY_RETRY` + `Retry-After`; lock timeouts → 409 retry; none of the listed shapes returns 500.
- `/site` makes 1 settings query; the worker holds ≤ 8 connections through one client.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A legitimate request waits > 10 s on a lock and now gets 409 | M×M | Retry code; P08 shortens the longest holder; env-tunable |
| Pool max 10 too small → 503 under load | M×M | Env per service; measure in W3 (k6); fails fast instead of stalling |
| PgBouncer rejects the startup params | L×H | 0 = not sent; documented role-level alternative |
| The fallback masks a module's intended 422 | L×M | Runs only after HttpException; module mappers unchanged; interceptor kept |
| Worker disconnects the client while a job still runs | L×M | Disconnect only after every `worker.close()` resolves |

## Security Considerations
Mapped and 5xx errors stay generic: no SQL, table names or values in responses. Logs carry codes and SQLSTATE only. No new secret.

## Next Steps
- Docs (docs-manager after Group A): deployment-guide env table (12 compose names); code-standards env and constants tables (`DB_BUSY_RETRY`, `CONCURRENT_UPDATE_RETRY` now also for lock timeouts, fallback rows, `DB_BUSY_RETRY_AFTER_SECONDS`); system-architecture (worker single client, pool budget).
- P07 relies on the fail-fast pool. P12 takes `main.ts` over in Group D.
- Rollback: revert; the env vars are optional, so old deploy configs keep working.

## Unresolved questions
1. Production pooler, `max_connections` and API replica count (plan Q3): they size `API_DB_POOL_MAX` and decide whether the 3 timeouts move to the DB role.
2. Enable an API `statement_timeout` (≈ 15 s) after the W3 k6 run?
