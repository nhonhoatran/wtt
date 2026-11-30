# Code review: P03 DB pool, timeouts and error mapping

Worktree `F:\wtt-wt\p03` (branch `w1/p03-db-pool`, base `206ec6b`). The changes are uncommitted: 18 modified files and 8 new ones. Reviewed against phase-03, including Validation Session 1. No source files were edited.

**Score: 8/10.** No critical issues. Safe to commit after I1 is fixed and I2 is decided. I3 is a deploy and docs gate, not a commit blocker.

## How the focus questions were checked
- **Startup parameters really reach Postgres.**
  - adapter-pg 7.10.1 passes the config straight to `new pg.Pool(this.config)` (`index.mjs:776`).
  - pg 8.23.1 sends `application_name`, `statement_timeout`, `lock_timeout` and `idle_in_transaction_session_timeout` in the startup packet only when the value is truthy (`client.js:543-572`; defaults are `false` in `defaults.js:65-73`). So 0 is never sent, even without the `> 0` guards.
  - The e2e test reads `10s`, `1min` and `kamito-api` through the real `PrismaService` (`kit.prisma`).
  - A live probe with the worker defaults showed the application name applied and lock, idle-in-tx and statement timeouts all `0`.
  - Query parameters in `DATABASE_URL` override these options (`connection-parameters.js:59-60`).
- **Prisma maxWait does not leak connections.** When a transaction starts after maxWait, Prisma 7.10 throws P2028, then waits for the late start, sends ROLLBACK and releases the client.
- **Error shapes match the map,** except P2037 (see I1). Raw queries always give P2010 with `cause.originalCode`. Generic model errors give P2039. 40001 and 40P01 on model queries give P2034. 53300 gives P2037. Errors that are not pg errors (pool timeouts) are rethrown as plain Errors.
- **Precedence.**
  - HttpExceptions are handled first, so module mappers keep priority.
  - `content-errors.interceptor.ts` is intact, and there are no other `@UseFilters` or `catchError` mappers.
  - `auto-schedule-conflict.ts` still imports `isRetryableDbConflict` from the filter.
  - 55P03 stays out of retry loops.
- **No leaks.** Response bodies are fixed strings. Logs carry only codes plus `safeErrorSummary`.
- **getMany.**
  - It runs one `findMany` and resolves values exactly like `get()` (`row?.value` null vs undefined).
  - A tsc probe in the scratchpad proved the tuple elements are inferred precisely, not `never`: wrong assignments and out-of-range destructuring fail.
  - `/site` drops from 15 parallel queries, which could take the whole pool of 10, to 1.
- **Worker.** One client is created in `main.ts` only (`createPrismaClient(` grep). Shutdown runs every `stop*()` first, then a single `$disconnect`, then `redis.quit`.
- **Tests are real.** They use real Postgres and real `PrismaClientKnownRequestError` instances. The getMany test uses a pass-through Proxy that counts calls, not a mock. Every F test fails on HEAD for the right reason: pool ignored, so no error; no lock_timeout, so the test hangs or gets P2028; getMany missing.
- **File size.** All files are under 200 lines (the largest is 109).

## Critical
None.

## Important

### I1. "DB busy" errors introduced by the new connect timeout still return 500
- **Where:** `apps/api/src/common/filters/db-error-map.ts:8-9`.
- **Scenario:**
  - Setting `connectionTimeoutMillis` (5 s) adds a new error. When a new connection cannot be set up in time (Postgres overloaded or failing over, slow TLS, cold pool, connections closed after the 10 s idle timeout), pg-pool throws `Error('Connection terminated due to connection timeout')` (pg-pool `index.js:276`). Only the queue-wait message `timeout exceeded when trying to connect` is mapped, so this one returns 500 `INTERNAL_ERROR`. Before P03 this error could not happen: the pool waited forever.
  - The same applies to `max_connections` being exhausted (53300 → P2037, or P2010 + 53300 on raw queries). That is the likeliest failure while the production `max_connections` and replica count are unknown (plan Q3).
- **Fix:**
  ```ts
  const DB_BUSY_PRISMA_CODES = new Set(['P2028', 'P2024', 'P2037']);
  const DB_BUSY_SQLSTATES = new Set(['53300', '57P03']); // too many connections, cannot connect now
  const POOL_TIMEOUT_MESSAGE = /timeout exceeded when trying to connect|Connection terminated due to connection timeout/i;
  // 503 branch: ... || (sqlState && DB_BUSY_SQLSTATES.has(sqlState)) || POOL_TIMEOUT_MESSAGE.test(message)
  ```
  Add three rows to the 503 `it.each` in `db-error-map.test.ts`:
  - `new Error('Connection terminated due to connection timeout')`
  - `prismaError('P2037')`
  - `prismaError('P2010', withCause('53300'))`

### I2. The API connect-timeout default (5 s) is out of step with its callers
- **Where:** `packages/shared/src/db-pool-env.ts:19`.
- **Scenario:**
  - **SSR callers give up at the same moment.** The public SSR fetch aborts at `API_FETCH_TIMEOUT_MS=5000` (`.env.example:111`, `docker-compose.yml:141`). When the pool is exhausted, the client aborts just as the API would answer 503, so the 503 and Retry-After rarely reach the public site. The API also finishes work nobody is waiting for. A request that needs two pool checkouts in a row can wait up to 10 s.
  - **Transactions give up earlier than their pool request.** Prisma's default `maxWait` is 2 s. A transaction gives up at 2 s with P2028 → 503, but its pool request stays queued for up to 3 s more. When a connection frees up, that request takes it ahead of real waiters (the queue is FIFO), and Prisma spends BEGIN and ROLLBACK on it. Under sustained overload this wastes capacity.
- **Fix:**
  - Change the API default to `connectTimeoutMs: 2_000` (equal to maxWait and well under the SSR timeout; 3 s is also fine). Update `db-pool-env.test.ts`, the `.env.example` defaults comment and the phase table. The k6 run in W3 can then tune it.
  - If you keep 5 s, record the reason in the phase file.

### I3. Behind PgBouncer the API would deploy "healthy" with every DB call failing (deploy gate, docs)
- **Where:** `.env.example:38-39`, `docker-compose.yml:73`.
- **Scenario:**
  - The production pooler is unknown. With the defaults, the API sends `lock_timeout` and `idle_in_transaction_session_timeout` as startup parameters.
  - PgBouncer rejects the login with "unsupported startup parameter" in any pool mode, not only transaction mode. If the parameters are listed in `ignore_startup_parameters`, PgBouncer silently drops them and the timeouts are not active.
  - The compose healthcheck calls `/health/live`, which does not touch the DB, so the rollout goes healthy. Only `/health/ready` would show it.
- **Fix (docs-manager or lead, before the first staging or prod deploy):**
  - Add a release-checklist step: confirm `DATABASE_URL` points at Postgres directly, or set `API_DB_LOCK_TIMEOUT_MS=0` and `API_DB_IDLE_IN_TX_TIMEOUT_MS=0` and use `ALTER ROLE ... SET`.
  - After deploy, check `GET /api/v1/health/ready` shows `database: up`.
  - Change the `.env.example` wording to: "PgBouncer (any pool mode) rejects them; `ignore_startup_parameters` silently drops them."
  - Note that `ALTER ROLE` settings also apply to the worker if it uses the same role.

## Medium

### M1. The fallback P2003 → 409 `IN_USE` triggers the admin's "hide instead of delete" flow
- **Where:** `db-error-map.ts:60`, consumed at `apps/admin/src/components/confirm-action-button.tsx:83`.
- **Scenario:** Any `ConfirmActionButton` action, not only deletes, that hits an unguarded foreign-key race now shows "Không xóa được vì đang được dùng" with an empty dependants list. Before P03 it showed a generic error toast. For deletes this matches the existing safety net (`rethrowForeignKeyAsInUse` → `inUseConflict()`). For non-delete actions it is misleading.
- **Fix (lead's call, since the spec mandates `IN_USE`):** keep it and accept the delete-only fit, or give the fallback its own code (for example `REFERENCE_CHANGED`).

### M2. Logs for mapped 5xx errors carry no status or code
- **Where:** `apps/api/src/common/filters/http-exception.filter.ts:74`.
- **Scenario:** In the filter's error log, a `DB_BUSY_RETRY` 503 from a plain pool-timeout Error looks exactly like a crash (`{msg, err:{type:'Error'}}`). Only the access log has the status. That makes match-day triage harder.
- **Fix:** `this.logger.error({ msg: 'request handler failed', status, code: body.error.code, ...logDetail, err: safeErrorSummary(exception) })`.
- Also consider logging 503 at warn: it writes one error line per rejected request, at peak load.

## Minor / nits
- **N1 `db-error-map.ts:33-36`.** `cause.originalCode` and `meta.code` are logged as `sqlState` without a format check, which goes against the repo rule in `safe-error-summary.ts:17`. Apply `SQLSTATE.test()` to all three sources.
- **N2 `app-settings.service.ts:39`.** The typing is verified correct, but `as never` would hide any future regression in the return shape. Use a named alias such as `type SettingValues<D> = { -readonly [K in keyof D]: ... }` and cast `as SettingValues<D>`.
- **N3 Worker connect timeout caps import waits.**
  - The worker's 30 s connect timeout caps the 120 s `maxWait` of the import transactions (`import-commit-processor.ts:84`, `import-validate-processor.ts:74`). They now fail after 30 s with a pool error.
  - Import commit has a single attempt, so it ends in GENERIC_FAILURE.
  - The chance is low (total concurrency 8 = pool max). Either document it or raise the worker default to 120 s, since no user waits on the worker.
- **N4 `.env.example`.** `WORKER_DB_POOL_MAX` is independent of the `*_CONCURRENCY` settings (`docker-compose.yml:94-114`). Add: "keep ≥ media + import + ranking + publishing (2) + public-mail".
- **N5 `.env.example`.** `API_DB_*` and `WORKER_DB_*` only work through compose. Local runs read `DB_*` directly. Add one comment line.
- **N6 `prisma-client-factory.ts:13`.** `pgConfig` is exported but has no test. Add a three-assert unit test for the "0 → key absent; application_name present" contract that PgBouncer safety relies on, or drop the export.
- **N7 `db-error-map.ts:74-76`.** 57014 means statement timeout or cancel, i.e. too slow, not "held by another operation". Revisit when `statement_timeout` is enabled after W3; 503 may fit better.
- **N8 DRY.** `ErrorResult` (`http-exception.filter.ts:40-45`) duplicates `MappedDbError` (`db-error-map.ts:19-25`).
- **N9 Pre-existing, belongs to P12.**
  - The shutdown chain stops at the first `stop*()` that rejects (`apps/worker/src/main.ts:51-63`): later workers are not closed, `$disconnect` is skipped, and the process exits with code 1.
  - The fire-and-forget `failImportJob` (`import-worker.ts:61-63`) can race `$disconnect`. That is now less likely than before.

## Tests I ran (isolated DB `kamito_tt_w1p03_test`, `print-db-target` checked)
- shared `db-pool-env.test.ts` 10/10. Shared full suite: 30 files, 161 tests, all pass.
- api `src/common/filters` plus both new e2e specs: 4 files, 35 tests, all pass.
- worker `worker-env.test.ts` 13/13. Worker full suite: 15 files, 95 tests, all pass.
- Typecheck is clean for api, worker, shared and db. Lint is clean for api and worker.
- getMany tuple-typing probe passed.
- The live worker-default session probe passed.
- **Not verified live:** the 8-connection cap under a burst. The two samples were inconclusive, and then the DB stopped answering: localhost:5433 now refuses TCP connections. This happened after my test runs, and the review did not cause it. The lead should restart the Postgres container before other agents need it.

## Unresolved questions
1. Production pooler, `max_connections` and API replica count (plan Q3). These decide I3 and the pool budget.
2. Lower the API connect default to 2 s (I2), or keep 5 s with a recorded reason?
3. Keep `IN_USE` for the fallback P2003 (M1), or use a distinct code?
