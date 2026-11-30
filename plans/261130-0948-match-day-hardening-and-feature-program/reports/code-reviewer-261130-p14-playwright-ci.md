# P14 code review: `client-e2e` CI job

Scope: uncommitted `.github/workflows/ci.yml` in F:\wtt-wt\p14 (branch w1/p14-client-playwright-ci), +86 lines (job appended at :211-295), nothing else changed. Read-only hand review standing in for actionlint, which did not run (docker denied; no YAML parser resolvable from the repo, so no programmatic parse either).

## Verdict
Score **9/10**. **Safe to commit.** No blocking issues. The job matches the phase Architecture block line for line and differs from `build-test` only in the deltas the spec lists.

## Hand lint (actionlint-equivalent)
- YAML: LF endings, final newline, no tabs, no trailing spaces; indentation uses even 2-space steps (2/4/6/8/10/12). Flow maps and sequences (`with: { node-version: 24.15.0 }`, `ports: [...]`) and the folded `options: >-` match the existing jobs. Plain scalars (`MAIL_FROM: Kamito CI <...>`, CSV values) are valid, and numeric-looking values are quoted.
- Keys: `runs-on`, `timeout-minutes`, `services.{image,env,ports,options}`, `env`, `steps.{uses,with,run,name,if}` are all valid. upload-artifact@v4 inputs (`name`, `path`, `if-no-files-found`, `retention-days`) are valid. The only expression is `failure()`. There is no `needs`, so the job runs in parallel like `admin-full-flow`. No secrets are referenced.
- Versions: checkout@v7, setup-node@v7 with Node 24.15.0, upload-artifact@v4. Images: postgres 17.11-alpine3.23, redis 8.2.11-alpine, mailpit v1.34.0. All are the same pins as the rest of the file.
- Workflow-level `permissions: contents: read` and `concurrency ... cancel-in-progress: true` apply unchanged.
- Main drift: `3d2cbdb..main` (7691364, 6e8eb5c) does not touch `.github/`, so the merge is clean.

## Runtime contract checks
- DB guard: `kamito_tt_ci_e2e_test` matches `^/[a-z][a-z0-9_]*_test$`. `MIGRATE_CONFIRM_TARGET=localhost:5432/kamito_tt_ci_e2e_test` equals `describeDbTarget().confirmKey` and the `test-database-target.ts` target (explicit port 5432). The pg_isready health check uses the same DB name.
- Env parity with the local run: I compared the variable names in the tester's sourced `test.env` (minus the variables the script unset) with the job env. The only variable set locally but not in the job is `SMTP_SECURE`, and the worker schema defaults it to `'false'`. Variables set only in the job are `CI`, `E2E_*_MODE` and `LOG_LEVEL`, which the script exported anyway. There is no root `.env` in the worktree, so `loadEnvFile` / `--env-file-if-exists` added nothing locally. This matches CI.
- Worker schema (`worker-env.ts`): every required key is present (`CLIENT_INTERNAL_URL`, `PUBLIC_SITE_URL`, `REVALIDATE_SECRET`, `SMTP_HOST`/`PORT`, `MAIL_FROM`, `UPLOAD_*`, `IMPORT_*`, `MEDIA_IMAGE_VARIANT_WIDTHS`). `QUEUE_PREFIX=kamito-tt:test` equals `kamito-tt:<APP_ENV>`.
- Client `serverEnv`: the job sets `PUBLIC_REVALIDATE_SECONDS` and `MATCHDAY_REVALIDATE_SECONDS`. `playwright.config.ts` injects `API_INTERNAL_URL`, `REVALIDATE_ALLOWED_HOSTS` and `API_FETCH_TIMEOUT_MS`.
- Ports: the apps use 3000/3001/3010 (defaults) and the services use 5432/6379/1025/8025, so nothing collides. `CLIENT_INTERNAL_URL`/`PUBLIC_SITE_URL` point to :3001 = `E2E_CLIENT_PORT` default.
- Readiness: GitHub waits for the pg/redis health checks before steps run. Playwright `webServer` polls `/api/v1/health/live`, `/api/health` and the worker `/health` (120 s each), and `CI=1` disables server reuse.
- Build order: migrate, then build db (needed because e2e imports `packages/db/dist`), then `seed:config`, then a turbo build of api/worker/client. With `NODE_ENV=test` as a turbo globalEnv, `next build` sees the same value it saw in the local run. `pnpm ... test:e2e --workers=1` passes the flag through to `playwright test`.
- Browser: `playwright install --with-deps chromium`, same as `admin-full-flow`. There are no `toHaveScreenshot`/snapshot specs, so Windows to Linux snapshot suffixes are not a risk. Relative imports in `tests/e2e` are all lowercase and match the tracked file names.
- Secrets: only throwaway literals, identical to `build-test` (lengths 36-40). The pull_request trigger needs no repo secrets, so fork PRs work.

## Issues
| # | Sev | Line | Problem | Fix |
|---|---|---|---|---|
| 1 | Low | 285-287 | If the job hits `timeout-minutes: 40`, GitHub cancels it. `failure()` is then false, so a hang (the case where traces matter most) uploads nothing. Playwright has no `globalTimeout`. | Add a step timeout to the test step, e.g. `timeout-minutes: 30`. A step timeout fails the step, not the job, so `if: failure()` still uploads. Keep the job timeout at 40. |
| 2 | Low | 279 | `pnpm db:print-target` only prints. The confirm guard runs only in the Playwright global-setup, after `migrate deploy`. That is harmless against an ephemeral service DB. | Optional: `pnpm db:print-target --confirm` fails fast on env drift. `admin-full-flow` uses the plain form, so either is acceptable. |
| 3 | Info | 286-295 | upload-artifact@v4 rejects a duplicate name in the same run. A "re-run failed jobs" attempt may collide with the first attempt's `client-e2e-report`. `admin-full-flow` has the same pattern. | Optional: `overwrite: true`. |
| 4 | Info | 235-271 | The 37-line env block duplicates `build-test` (DRY). | The spec asked for a copy. Later, a YAML anchor (supported by Actions) could share it. Not for this phase. |
| 5 | Info | spec | Success criterion "skips ≤ 2026-11-25 run (15)": the local run had 16 skips. The suite grew from 134 to 170 tests, and all skips are declared by project, viewport or env. | Reword the criterion as "only spec-declared skips". Not a code issue. |

## Edge cases checked
- Separate runners per job, so no port or DB contention with `build-test` or the `admin-full-flow` matrix.
- Mailpit has no health options (same as `build-test`). The first mail spec runs minutes after start, so this is acceptable.
- Failure artifacts hold the HTML report, traces and `e2e-world.json` (throwaway fixture data, 7-day retention). The `/api/revalidate` secret header is sent by Node in global-setup, not by the browser, so it is not captured in traces.
- The CSP spec runs because `CSP_MODE=enforce`. The `csp-violation ... eval` log lines are the spec's deliberate probe.

## Evidence
- Local CI-equivalent run: 170 tests, 154 pass / 16 skip / 0 fail / 0 flaky, 297 s (scratchpad `p14-run.sh` / `p14-run.log`).
- actionlint: NOT run. The owner should run it, or rely on the first GitHub run.

## Unresolved questions
1. Owner-side actionlint run (or first real GitHub run link) still outstanding.
2. Every-PR vs main-only trigger (phase Q1) left at default every-PR.
