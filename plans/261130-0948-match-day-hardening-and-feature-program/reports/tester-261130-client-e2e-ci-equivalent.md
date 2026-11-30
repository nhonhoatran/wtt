# P14 client-e2e CI-equivalent local run (2026-11-30)

Worktree F:\wtt-wt\p14 (branch w1/p14-client-playwright-ci). DB kamito_tt_w1p14_test (localhost:5433), Redis db 14, Mailpit 1025/8025.
Mirrors job steps: db:print-target, migrate deploy, build @kamito/db, seed:config, turbo build api+worker+client, `test:e2e --workers=1`.
Env = job env (STORAGE_DRIVER=local, CSP_MODE=enforce, E2E_NEXT_MODE=start, E2E_API_MODE=dist, E2E_WORKER_MODE=dist, CI=1, REVALIDATE secs 60/30); S3_* and PUBLIC_AUTH_SMTP_* unset like CI.
Local-only diffs: ports API 3120 / Next 3121 / worker 3122 (no collision with parallel agents; CLIENT_INTERNAL_URL/PUBLIC_SITE_URL follow); Postgres 5433, Redis 6380/14.
Script: scratchpad p14-run.sh / p14-run.log.

## Result
- 170 tests, 1 worker, desktop+mobile projects (chromium): 154 passed, 16 skipped, 0 failed, 0 flaky.
- e2e duration 297 s (4.9 m); build of 3 apps ~56 s; migrate+seed ~10 s. Well under 40 min.
- Skips are spec-declared project/viewport/env skips (e.g. "mobile layout ... 390px" on desktop project; desktop-only/mobile-only print, rate-limit, SEO, content-home cases).
- Baseline 2026-11-25: 119 pass / 15 skip / 0 fail (229 s); suite has grown since (170 tests), skips 16 vs 15 (+1 new project-scoped skip). Not a failure.
- Log noise: pg deprecation warning; "csp-violation script-src eval" lines come from the CSP spec's deliberate probe (spec passes).

## YAML check
- git diff: only .github/workflows/ci.yml, +86 lines (file now 295 lines); grep -c test:e2e = 1.
- Structural diff vs build-test (diff of the two blocks): differs only in POSTGRES_DB/URL/target (kamito_tt_ci_e2e_test), timeout-minutes 40, s3 service + S3_* + bucket step dropped, STORAGE_DRIVER=local, added PUBLIC_REVALIDATE_SECONDS, MATCHDAY_REVALIDATE_SECONDS, CSP_MODE, E2E_*_MODE, CI; steps per plan. Services postgres/redis/mailpit identical images/options; no `needs`; triggers workflow-level (same as build-test).
- No YAML parser lib reachable (node_modules reads blocked, no python) -> no programmatic parse.
- actionlint NOT run: `wsl.exe -e docker run rhysd/actionlint` was denied by the auto-mode permission classifier. Needs owner approval/run.
