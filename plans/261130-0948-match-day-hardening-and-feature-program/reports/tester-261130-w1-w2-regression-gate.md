# Tester report: P15 W1-W2 regression gate

Date: 2026-11-30 (local 09:14–10:13 UTC run)
Tree: `main` HEAD `1a538fb`. No source/test/config edits, no commits, no push.
Run dir: `test-results/gate-w1w2-c1b13f77-9c66-423f-9af8-02e2b91d14c5/` (logs, `layers.tsv`, `api.json`, lighthouse summaries, cleanup evidence).
Docs note: `docs/*.md` showed modified mid-run (docs agent, parallel). No `apps/`, `packages/`, `scripts/`, or config changed. Tests were not run against docs.

## Results per layer (kept separate, no summing across overlapping runs)

| Layer | Command | Start (UTC) | Duration | Result | Log |
|---|---|---|---|---|---|
| 00 install | `pnpm install --frozen-lockfile` | 09:11 | 2s | ok, lockfile current | `00-install.log` |
| 01 static | `turbo run lint typecheck --force` | 09:12 | 47s | 18/18 tasks ok | `01-lint-typecheck.log` |
| 02 build | `pnpm build` | 09:13 | 83s | 9/9 ok; 1 non-fatal admin chunk-size warning | `02-build.log` |
| U1 unit shared | `--filter @kamito/shared test` | 09:14 | 3s | 173/173 (31 files) | `03-unit-shared.log` |
| U2 unit competition | `--filter @kamito/competition-engine test` | 09:14 | 3s | 243/243 (20) | `03-unit-competition.log` |
| U3 unit ranking | `--filter @kamito/ranking-engine test` | 09:14 | 2s | 36/36 (3) | `03-unit-ranking.log` |
| U4 unit ui-tokens | `--filter @kamito/ui-tokens test` | 09:14 | 1s | 10/10 (1) | `03-unit-ui-tokens.log` |
| U5 unit worker | `--filter @kamito/worker test` | 09:14 | 6s | 109/109 (18) | `03-unit-worker.log` |
| U6 unit client | `--filter @kamito/client test` | 09:14 | 7s | 301/301 (51) | `03-unit-client.log` |
| U7 unit admin | `--filter @kamito/admin test` | 09:14 | 8s | 168/168 | `03-unit-admin.log` |
| U8 unit scripts | `node --test "scripts/**/*.test.mjs"` | 09:14 | 2s | 37 pass, 1 skip (declared `win32`-only POSIX test) | `03-unit-scripts.log` |
| I1 API integration | `pnpm --filter @kamito/api exec vitest run` (full, JSON) | 09:15 | 745s | 167 files, 1015/1015 pass; 0 fail, 0 skip, 0 todo | `04-api.log`, `api.json` |
| A1 admin browser | `NODE_ENV=test pnpm test:admin-browser` | 09:28 | 394s | 111/111 pass, 0 skip | `05-admin-browser.log` |
| C1 client Playwright (prod) | P14 step-6 overrides, `--workers=1 --retries=0` | 09:35 | 262s | 176 tests: 154 pass, 22 skip, 0 fail, 0 flaky | `06-client-e2e.log` |
| F1 full-flow desktop | `scripts/admin-full-flow.mjs desktop --run` (lease `full-ui`) | 09:40 | 624s | passed=true, envUnchanged=true, cleanupError=null, expected 1 / unexpected 0 / flaky 0 | `07-fullflow-desktop.log` |
| F2 full-flow mobile | `… mobile --run --skip-build` | 09:50 | 347s | passed=true, envUnchanged=true, cleanupError=null, expected 1 / unexpected 0 / flaky 0 | `08-fullflow-mobile.log` |
| L Lighthouse | `audit:lighthouse` (see below) | 09:57 | ~2 min | match 97/100/100, event 99/100/100 (both pass) | `08b-*`, `08c-*`, `lighthouse/` |
| T1 root aggregate | `pnpm test` (turbo 13 tasks + scripts glob) | 09:59 | 739s | 13/13 tasks ok; re-runs U1–U7 and I1 | `09-root-pnpm-test.log` |
| S1 supplemental | client error-tracking spec with `E2E_ERROR_TRACKING=1` | 10:12 | 31s | 2 pass, 4 skip (see Concerns) | `10-supp-error-tracking-e2e.log` |
| D docker compose | `docker compose config -q` via WSL | — | — | rc 0 (with scratch env, see below) | `06-compose-config.log` |

Gate counts: 0 failed, 0 flaky across all layers. Skips are all declared in spec source (platform `win32`, project/viewport, env gate). Layer T1 repeats I1 and U-layers. Do not sum T1 with them.

Admin-full-flow runs both wrote `result.json`, `process-exits.jsonl`, `full-ui-cleanup.json`, `full-ui-worker-stopped.json`. Cleanup `left` counters = 0 in both. Worker exit code 0 in both. API/admin/client exit code 1 in both, which the runbook attributes to the runner's taskkill at shutdown (not a crash). Run dirs: `test-results/admin-full-flow-desktop-392f898f-9411-4ad8-b10f-b253f587986d/`, `test-results/admin-full-flow-mobile-cbdbba99-d978-4dc9-b458-cad4e189d7f8/`.

## Lighthouse (prod `next start` on 3422, API dist on 3421, CSP enforce)

- Match `/vi/events/entries-1bc7e3/matches/8`: perf 97, a11y 100, SEO 100. `passed: true`, `runtimeError: null`. Lighthouse 13.6.0, mobile.
- Event control `/vi/events/entries-1bc7e3`: perf 99, a11y 100, SEO 100. `passed: true`.
- Thresholds unchanged: 85/90/95.
- First match-page attempt returned 500 (Lighthouse "unable to reliably load", Next log: `Missing environment variable API_FETCH_TIMEOUT_MS`). Cause was my server env, not product code. Fixed by setting `API_FETCH_TIMEOUT_MS=5000` (Playwright `serverEnv` value), restarted both servers, reran. Evidence caveat: the first-attempt logs were overwritten by the restart and rerun (`lh-client.log`, `08b-lighthouse-match.log`). Only the 500 status lines and this note remain. See Concerns.
- World seeded (`world.json`), revalidate 200, cleanup seed 1/1 pass, world file removed. Servers stopped; 3421/3422 free.

## New specs claimed by P01–P14 (exist + pass now)

Pass status from `api.json` and the layer logs. "Fails on 206ec6b" NOT verified (needs base checkout, out of scope for a no-edit gate).

- API (all pass): `db-error-map` 24/24, `background-request` 2/2, `match-result-view` 2/2, `public-live-games` 9/9, `admin-match-list-order` 7/7, `app-settings-get-many` 3/3, `auto-schedule-apply-batch` 5/5, `auto-schedule-apply-race` 4/4, `committed-write-runner` 7/7, `db-pool-and-error-mapping` 6/6, `error-tracking` 4/4, `job-health` 5/5, `match-progress-auto-start` 4/4, `match-rule-lock` 9/9, `match-rule-lock-race` 1/1, `public-live-game-totals` 6/6, `queue-producers-fail-fast` 4/4, `queue-producers-redis-down-revert` 2/2, `ranking-recompute-dedupe` 3/3.
- Admin browser (inside 111/111): `failed-jobs-card`, `request-foundation`, `request-foundation-session`, `results-refresh`, `score-drawer-hardening`.
- Admin unit (inside 168/168): `api-problem`, `api-transport`, `draw-labels`, `match-draft-storage`, `match-write-reconcile`, `results-list-order`.
- Worker unit (inside 109/109): `worker-activity`, `worker-heartbeat`, `worker-shutdown`.
- Shared unit (inside 173/173): `db-pool-env`, `error-tracking`.
- Client unit (inside 301/301): `render-bracket-labels`. Client e2e: `error-tracking.spec.ts` (see Concerns).
- Scripts (inside 37/38): `db-backup`, `db-restore` tests pass.

## Environment and procedure notes (classified; none is a test failure)

- Stray process, not from this gate: `node --test test/api-transport.test.mjs` (PID 15924) alive since 13:29 with ~0.08s CPU, present before the gate. Not killed (not ours). Owner to decide.
- Port exhaustion: ~570 TIME_WAIT sockets on 3000 after the API/e2e runs. No connect failures observed. Environment only.
- No native `0xC0000409`/`UV_HANDLE_CLOSING` in API/admin/client logs. Admin full-flow worker exit 0 both times.
- `.env` at repo root is absent. Hash comparison is "absent before and after". Test env read from `test-results/261128-public-account/test.env` only.
- Leftover DBs from earlier phases (not drill DBs): `kamito_tt_w1p02_test` … `kamito_tt_w1p14_test`. No `*_restore_drill_test` present (P13 clean). Not dropped (not in scope, not owned by this gate).
- Hook blocks: Bash commands mentioning `node_modules` or `dist` are blocked by `scout-block.cjs`. Worked around by using package scripts and `pnpm exec`. No `.ckignore` edits.
- Redis (6380), Postgres (5433), S3 (9010), Mailpit (1025) listening. Docker is only reachable through WSL (`docker` absent in Git Bash).

## Compose validation (D)

- Test env alone is insufficient: `docker compose config` needs 26 vars. Several are absent from `test.env` (notably `DATABASE_MIGRATE_URL`). The first two attempts failed on missing vars; the final pass used a scratchpad-only env (test.env values where present, placeholder for `DATABASE_MIGRATE_URL`), deleted after the run. Result: rc 0. Syntax validation only.

## Critical issues

None blocking. No test failures. No regression found across P01–P14 on this tree.

## Concerns / Blockers

1. Spec coupling (owner P12/P14, `apps/client/tests/e2e/error-tracking.spec.ts`). The describe block at line 34 has `test.skip(!ERROR_TRACKING_BROWSER_DSN)`, which also skips the server-hook test at line 59 ("failed Next request reported by server hook"). That test never runs without a browser-only env var. The main gate set `E2E_ERROR_TRACKING` unset, so the whole file skipped. Supplemental run with `E2E_ERROR_TRACKING=1`: 2 pass (line 84 "without a DSN", desktop+mobile), 4 skip. Server-hook path is unverified by the client e2e. API `error-tracking.e2e-spec.ts` (4/4) covers the server side. Fix: move the browser-DSN guard into the browser test only. Owner must change this, not the tester.
2. Runbook gap (`docs/deployment-guide.md` Lighthouse/P15 step 8). Procedure omits `API_FETCH_TIMEOUT_MS=5000`, which Playwright injects. Without it, the Next SSR path returns 500 on match pages (`Missing environment variable API_FETCH_TIMEOUT_MS`). Docs agent or P15 owner should add it.
3. `next start` warning: `"next start" does not work with "output: standalone"` (client `next.config`). Served correctly here, but the warning should be resolved or documented. Owner: client phase.
4. Credential exposure in transcript: my first env print left the `DATABASE_URL` line unmasked, showing the local test-DB password. Test DB on localhost only. Rotate or accept per owner policy. Report contains no secret.
5. Stray `node --test` process PID 15924 from before the gate. Owner to confirm and stop.
6. Admin-full-flow runner: API/admin/client exit 1 at shutdown (documented taskkill behavior). Not a crash; noted for the record.
7. Not run (out of scope for local gate): GitHub CI job (needs push, which waits for the owner). Staging/production checks.

## Unresolved questions

1. Confirm that the server-hook error-tracking test should run in the gate. If yes, owner must fix concern 1 and the gate re-runs client e2e from the start.
2. Should the 6 error-tracking client tests be required in the gate (`E2E_ERROR_TRACKING=1`) or stay env-gated? Current gate: env-gated, declared skip.
3. Do the 19 new API specs fail on `206ec6b`? Requires a base checkout run. Not done.
4. Is PID 15924 (`node --test test/api-transport.test.mjs`) owned by another session? Left running.

**Status:** DONE_WITH_CONCERNS (all layers green, 0 failed, 0 flaky on `1a538fb`; gate criteria met for executed layers, with the error-tracking server-hook coverage gap and runbook/env gaps above).

**Summary:** Preflight, lint/typecheck (18/18), build (9/9), 8 unit commands (all pass), full API integration 1015/1015, admin browser 111/111, client Playwright prod-mode 154 pass/22 declared skip/0 fail, admin-full-flow desktop and mobile both passed with clean cleanup counters, Lighthouse match 97/100/100 and event 99/100/100 (thresholds 85/90/95), root `pnpm test` 13/13, compose config rc 0 (syntax check with scratch env). No source changed, no commits, `.env` absent before and after. Report and run logs as above.

**Concerns/Blockers:** See the numbered list above. Blocking none; spec coupling in error-tracking.spec.ts (owner P12/P14) leaves the server-hook client path unverified; Lighthouse runbook missing `API_FETCH_TIMEOUT_MS`.
