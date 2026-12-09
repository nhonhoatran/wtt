# Phase 14 — Client Playwright job in CI (Group E)

**Status: completed (66bd539)** · actionlint NOT run (owner). Reports: `fullstack-developer-261130-p14-playwright-ci.md`, `code-reviewer-261130-p14-playwright-ci.md` (9/10), `tester-261130-client-e2e-ci-equivalent.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-14-client-playwright-job-in-ci.md`
Blocked by: group D done (suite must already pass locally). Parallel with P13 (P13 owns root `package.json` and `.gitignore`).
<!-- Updated: Validation Session 1 - job uses the same triggers as build-test; user chose commits to main without push, so the job is proven by a local CI-equivalent run until the owner pushes (lead) -->

## Context Links
- `.github/workflows/ci.yml` (209 lines): `build-test` (services Postgres/Redis/RustFS/Mailpit + full env, `:60-152`), `admin-full-flow` (chromium install, artifacts, `timeout-minutes: 45`, `:154-209`)
- `apps/client/playwright.config.ts` (3 web servers: API `:42-48`, Next `:51-56`, worker `:59-66`; projects desktop 1440 / mobile 390; `workers: 2`, `retries: 0`; `CI=1` disables server reuse)
- `apps/client/tests/e2e/{global-setup.ts, support/test-database-target.ts}` (DB must be local `*_test` + exact `MIGRATE_CONFIRM_TARGET`); `docs/deployment-guide.md` §Playwright e2e (client) — verified production-mode runs used `E2E_NEXT_MODE=start`, `E2E_API_MODE=dist`, worker 1, retries 0, CSP enforce (119 pass / 15 skip / 0 fail, 229 s)

## Overview
Priority P2 · pending · effort S (~0.5 d). One new job `client-e2e` that builds the apps and runs the public suite in chromium (both projects) against seeded fixtures; uploads report and traces on failure. Closes deployment-guide open item 25 (no Playwright in CI).

## Key Insights
- Every client spec self-seeds through `global-setup` (`public-world.seed.ts` via `vitest.playwright.config.ts`) and cleans in `global-teardown` → no extra fixture step beyond migrate + `seed:config`.
- The worker is started by the config (mail + revalidate) → needs SMTP (Mailpit) and `CLIENT_INTERNAL_URL=http://localhost:3001`. `REVALIDATE_ALLOWED_HOSTS`, `PUBLIC_SITE_URL`, `API_FETCH_TIMEOUT_MS` are set by the config.
- Client also needs `PUBLIC_REVALIDATE_SECONDS`, `MATCHDAY_REVALIDATE_SECONDS` (absent from `build-test` env).
- `STORAGE_DRIVER=local` is enough for the public suite (2026-11-19 verified run) → no RustFS service or bucket step.
- `content-security-policy.spec.ts` runs only with `CSP_MODE=enforce` → set it (matches the verified production-mode run).

## Requirements
- F: job on the same triggers as the workflow; services Postgres 17.11 (`kamito_tt_ci_e2e_test`), Redis 8.2.11, Mailpit v1.34.0; `playwright install --with-deps chromium`; migrate + build db + `seed:config`; build api, worker, client; run `pnpm --filter @kamito/client test:e2e --workers=1`; artifacts on failure; `timeout-minutes: 40`.
- NF: no change to root `package.json`, `playwright.config.ts`, or other jobs; pinned images/actions as in the file; CI-only secrets are throwaway literals like `build-test`.

## Architecture
```yaml
  client-e2e:
    runs-on: ubuntu-24.04
    timeout-minutes: 40
    services: { postgres: (as build-test, POSTGRES_DB kamito_tt_ci_e2e_test), redis: (as build-test), mailpit: (as build-test) }
    env:   # build-test env minus S3_*, plus:
      DATABASE_URL: postgresql://kamito:ci-only-password@localhost:5432/kamito_tt_ci_e2e_test
      MIGRATE_CONFIRM_TARGET: localhost:5432/kamito_tt_ci_e2e_test
      STORAGE_DRIVER: local
      CLIENT_INTERNAL_URL: http://localhost:3001
      PUBLIC_REVALIDATE_SECONDS: "60"
      MATCHDAY_REVALIDATE_SECONDS: "30"
      CSP_MODE: enforce
      E2E_NEXT_MODE: start
      E2E_API_MODE: dist
      E2E_WORKER_MODE: dist
      CI: "1"
    steps: checkout@v7 · setup-node@v7 24.15.0 · corepack enable · pnpm install --frozen-lockfile
      · pnpm --filter @kamito/client exec playwright install --with-deps chromium
      · pnpm db:print-target · prisma migrate deploy · turbo build --filter=@kamito/db · seed:config
      · pnpm exec turbo run build --filter=@kamito/api --filter=@kamito/worker --filter=@kamito/client
      · pnpm --filter @kamito/client test:e2e --workers=1
      · if: failure() → upload-artifact@v4 `client-e2e-report` (apps/client/playwright-report/**, apps/client/test-results/**), retention-days: 7
```

## Related Code Files
- Modify: `.github/workflows/ci.yml` (append the job only)
- Create: none
- Must not touch: root `package.json`, `.gitignore` (P13), `apps/client/playwright.config.ts`, `apps/client/tests/**`, other CI jobs, `docs/**` (docs-manager updates the Playwright section and open item 25 after group E).

## Implementation Steps
1. Copy service blocks and the env block from `build-test` (drop S3, mail stays); add the lines above.
2. Add steps as listed; keep step names short; no `continue-on-error`, no retries flag.
3. Lint the workflow with actionlint in Docker (pin a tag ≥ 14 days old, MIT): `wsl.exe -e docker run --rm -v /mnt/f/wtt:/repo -w /repo rhysd/actionlint:<tag> .github/workflows/ci.yml`.
4. CI-equivalent local run (below) with the same env overrides, process-only; record pass/skip/fail counts and duration in `plans/reports/tester-261130-client-e2e-ci-equivalent.md`.
5. First real run happens on the next push/PR the user asks for; report its link when it exists.

## Tests
- The job itself is the test. Before: no client e2e in CI (grep `test:e2e` in `ci.yml` → 0 hits, **fails the "client e2e runs in CI" check on HEAD**). After: actionlint clean; CI-equivalent local run 0 failed, 0 flaky, skips only those declared by specs (viewport/project/env).

## Checks
```bash
cd /f/wtt && grep -c "test:e2e" .github/workflows/ci.yml          # 1
wsl.exe -e docker run --rm -v /mnt/f/wtt:/repo -w /repo rhysd/actionlint:<tag> .github/workflows/ci.yml
set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target                                              # localhost:5433/kamito_tt_phase12_test
pnpm exec turbo run build --filter=@kamito/api --filter=@kamito/worker --filter=@kamito/client
STORAGE_DRIVER=local CSP_MODE=enforce E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist CI=1 \
  PUBLIC_REVALIDATE_SECONDS=60 MATCHDAY_REVALIDATE_SECONDS=30 CLIENT_INTERNAL_URL=http://localhost:3001 \
  pnpm --filter @kamito/client test:e2e --workers=1
```
(No other Next dev server on 3001, dev worker stopped, ports 3000/3001/3010 free; do not run while P15 or an API suite uses the same DB.)

## Todo List
- [x] Job block (services, env, steps, artifacts, timeout)
- [x] Full actionlint 1.7.7 with ShellCheck: exit 0 after fixes (`abaec8ac`); fresh command/timestamp/exit retained in `test-results/priority-ci-desktop-261209/actionlint-final.log` (2026-12-09).
- [x] CI-equivalent local run recorded (170 tests: 154 pass / 16 skip; gate on main 176 / 22 skip)
- [x] Handoff note for docs-manager (deployment guide §Playwright, open item 25)

Sync note: success criterion "skips ≤ 2025-11-25 production run (15)" is NOT met strictly: 16 skips in the CI-equivalent run (+1 project-scoped skip, reported as non-failure). Owner to decide: accept or trim. First GitHub run is the real proof (owner action, ~40 min cap).

## Success Criteria
`ci.yml` has a `client-e2e` job that differs from `build-test` only where listed; actionlint 0 findings; local CI-equivalent run green with ≤ the skips of the 2026-11-25 production run; artifacts configured for failure only.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Runtime > 40 min on the runner | L×M | Build only 3 apps + deps; worker 1 measured 229 s locally; raise only with evidence |
| Flaky spec in CI (rate limit, mail timing) | M×M | `retries: 0` kept; failure artifacts with traces; fix the spec, do not skip |
| Port clash with services | L×L | Services use 5432/6379/1025/8025; app ports 3000/3001/3010 |

## Security Considerations
Only throwaway CI literals, same as `build-test`; `permissions: contents: read` unchanged; artifacts hold fixture data only (no real PII), 7-day retention.

## Next Steps
P15 relies on the same command set. Optional later: shard desktop/mobile into a matrix if the job grows. Rollback: delete the job block.

## Unresolved questions
1. Run the job on every PR (default) or only on `main` pushes to save minutes?
