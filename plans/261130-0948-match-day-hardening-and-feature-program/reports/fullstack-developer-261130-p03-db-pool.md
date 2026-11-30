# P03 DB pool, timeouts, error mapping - implementation report

Worktree F:\wtt-wt\p03 (branch w1/p03-db-pool), nothing committed.

## Files (18 modified, 8 new; +158/-67 tracked)
Modified: .env.example, docker-compose.yml, packages/db/src/prisma-client-factory.ts, packages/shared/src/index.ts, api env-schema.ts, prisma.service.ts, http-exception.filter.ts (+test), app-settings.service.ts, public-site.query.ts, worker main.ts, worker-env.ts (+test), import/media/public-mail/publishing/ranking-worker.ts.
New: packages/shared/src/db-pool-env.ts (+test), api common/filters/db-error-map.ts (+test), api test/db-pool-and-error-mapping.e2e-spec.ts, test/app-settings-get-many.e2e-spec.ts.
All < 200 lines, kebab-case. content-errors.interceptor.ts and auto-schedule-conflict.ts untouched (the latter still imports isRetryableDbConflict, re-exported from the filter).

## Defaults and env names (both services read DB_*; compose maps API_DB_* / WORKER_DB_*)
| env | API | Worker |
|---|---|---|
| DB_POOL_MAX (1-100) | 10 | 8 |
| DB_POOL_CONNECT_TIMEOUT_MS (>=100) | 2000 | 120000 |
| DB_POOL_IDLE_TIMEOUT_MS (>=0) | 10000 | 10000 |
| DB_LOCK_TIMEOUT_MS (0=off) | 10000 | 0 |
| DB_IDLE_IN_TX_TIMEOUT_MS | 60000 | 0 |
| DB_STATEMENT_TIMEOUT_MS | 0 (deferred until after W3 k6) | 0 |
application_name: kamito-api / kamito-worker. 0 = parameter not sent. All optional; empty compose values fall back to defaults.

## Tests (F = failed on HEAD)
Before (implementation stashed, tests in place; 8 e2e + units):
- shared db-pool-env.test.ts: suite fails (module missing)
- worker worker-env.test.ts: 2 failed / 11 passed
- api src/common/filters: db-error-map.test.ts fails (module missing), http-exception.filter.test.ts Retry-After test fails (500 vs 503)
- api db-pool-and-error-mapping + app-settings-get-many e2e: 8/8 failed (session settings 0/0/empty; no 503/409; getMany missing)
After: shared 10/10, worker 13/13, api filters + 2 new e2e + 9 regression suites (public-site, settings-replica-consistency, health, cms-resources, match-concurrency, draw-locks, player-merge-concurrency, group-standings-concurrency, auto-scheduling) = 13 files, 74 tests, all pass.
Typecheck: db, shared, api, worker clean. Lint: api, worker clean (db/shared have no lint script).
grep createPrismaClient( in worker/src: only main.ts:1.
Worker smoke: `pnpm --filter @kamito/worker dev` printed "worker started", /health ok, stopped cleanly. Connection count per application_name was NOT observed: pool is lazy with idle timeout 10 s and the idle worker made no queries; psql is not installed here. Pool cap (8) is enforced by config, covered by the unit test.

## Deviations / notes
1. Test env file has QUEUE_PREFIX=kamito-tt:test-w1p03, which fails isQueuePrefixValid (APP_ENV=test needs second segment exactly "test"). Env file not edited; I overrode per command: `export QUEUE_PREFIX=kamito-tt:test:w1p03` (still isolated). The lead should fix the env file or use this override.
2. Defaults object also carries idleTimeoutMs and statementTimeoutMs (phase sketch omitted them) so the shape is complete.
3. 5xx handling: mapped 503 (DB_BUSY_RETRY) logs at error with prismaCode/sqlState (5xx stay error); mapped <500 logs warn with codes only. toErrorBody now returns headers + logDetail extra fields (not in the response body).
4. Test helper note: `pg_advisory_xact_lock` returns void, so the e2e uses $executeRaw (Prisma cannot read a void column).
5. Worker start functions now take `(env, redis, prisma, logger)`; shutdown disconnects once after all stop*() calls.
6. getMany return cast `as never` (positional mapped type), commented in code.

## Open issues
- Live per-application_name connection count not verified (see smoke).
- P12 takes main.ts over later (signature already updated).
- Docs impact: major-ish (deployment-guide env table, code-standards codes, system-architecture worker single client) for docs-manager.
