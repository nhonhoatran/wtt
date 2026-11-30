# Docs input from P03 — release checklist: database connection

For the docs-manager pass after Group A (deployment-guide release/deploy checklist + env table). Source: P03 implementer, reviewed (code-reviewer I3).

**Database connection (before the first staging or production deploy, and after any change of DB endpoint)**
1. Confirm `DATABASE_URL` (and the worker's) points at Postgres directly, not at PgBouncer. If a pooler sits in between, set `API_DB_LOCK_TIMEOUT_MS=0`, `API_DB_IDLE_IN_TX_TIMEOUT_MS=0`, `API_DB_STATEMENT_TIMEOUT_MS=0` and the same three for `WORKER_DB_*`, then apply limits on the role: `ALTER ROLE <app_role> SET lock_timeout = '10s'; ALTER ROLE <app_role> SET idle_in_transaction_session_timeout = '60s';` (role settings also hit the worker if it shares the role — use a separate worker role or accept the limits).
2. PgBouncer rejects these startup parameters in any pool mode; `ignore_startup_parameters` drops them silently, so the timeouts would not be active.
3. After deploy, `GET /api/v1/health/ready` must report `database: up`. `/health/live` and the compose healthcheck do not touch the DB.
4. Budget: API replicas × `API_DB_POOL_MAX` + `WORKER_DB_POOL_MAX` + migrate < Postgres `max_connections`; `WORKER_DB_POOL_MAX` ≥ sum of DB-using worker concurrencies.
5. `SELECT application_name, count(*) FROM pg_stat_activity GROUP BY 1` — `kamito-api` / `kamito-worker` stay within their pool sizes.

Defaults (env-tunable): API pool 10, connect wait 2000 ms, lock_timeout 10000 ms, idle-in-tx 60000 ms, statement_timeout off; worker pool 8, connect wait 120000 ms, timeouts off. New error codes: 503 `DB_BUSY_RETRY` (+Retry-After), 409 `CONCURRENT_UPDATE_RETRY` (lock/cancel), fallback 404/409 `IN_USE`/`DUPLICATE`.
