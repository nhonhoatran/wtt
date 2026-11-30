# Phase 15 — W1-W2 regression gate (Group F)

**Status: completed (1a538fb)** · gate GREEN, DONE_WITH_CONCERNS · report: `reports/tester-261130-w1-w2-regression-gate.md` · W1–W2 result in plan.md

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-15-w1-w2-regression-gate.md`
Blocked by: P01-P14 done and their docs passes merged. Parallel with nothing (owns the `_test` DB, ports 3000-3010, 3371-3373, 3421-3422 for the whole run). Executed by a `tester` agent; fixes go through `debugger` + the owning phase's agent.
<!-- Updated: Validation Session 1 - commits go straight to main, one per phase, no push (user); real CI run waits for the owner's push -->

## Context Links
- `docs/code-standards.md` §Kiểm thử (Windows `0xC0000409` rule, dev worker must be stopped, report must separate unit / API / browser / mock / staging)
- `docs/deployment-guide.md` §Playwright e2e (client), §Admin full-flow (runner, lease, lock, `.env` hash), Lighthouse runner `apps/client/tests/performance/lighthouse-audit.mjs` (thresholds 85/90/95)
- Past incident: `NODE_ENV=production` in a shared env file made `ranking-date-context.browser.mjs` fail 8/8 → admin browser suite runs with `NODE_ENV=test`, asserted before start.
- Ownership for routing failures: this plan's `file-ownership-matrix.md`

## Overview
Priority P1 · pending · effort M (~0.5-1 d wall clock). One sequential run of every gate on the integrated tree; nothing is retried or skipped to get green.

## Requirements
- F: lint, typecheck, unit (all packages + `scripts/**`), API integration on `_test`, admin browser suite, client Playwright (production mode, CI-equivalent), admin-full-flow desktop + mobile, Lighthouse on a public match page, build.
- NF: process-only env; never edit `.env` or `test-results/**/test.env`; `.env` sha256 identical before/after; every fixture/world/drill DB cleaned; raw logs kept.

## Architecture
Run dir `test-results/gate-w1w2-<uuid>/` (logs, JSON reporters, Lighthouse output, cleanup evidence). Report `plans/reports/tester-261130-w1-w2-regression-gate.md` with one table per layer: command, start/end, pass/fail/skip, duration, log path. Failure routing: file path → owner phase (matrix) → `debugger` diagnoses with the failing test name + log excerpt → owner agent fixes → re-run **that layer from the start**.

## Related Code Files
- Create: the report file and the run dir only.
- Must not touch: any source, test, config, CI or docs file. A fix is never made by the tester.

## Implementation Steps
1. Preflight: `git status` (no uncommitted changes outside the plan dir, or list them); `sha256sum .env`; dev worker stopped; ports free (`netstat -ano | grep -E ':(3000|3001|3010|3371|3372|3373|3421|3422) '` empty); no other Next dev for this checkout; `pnpm db:print-target` = `localhost:5433/kamito_tt_phase12_test`; `prisma migrate status` up to date (apply `migrate deploy` to `_test` only if a W1/W2 migration is pending); `echo $NODE_ENV` = `test`; no `*_restore_drill_test` DB left (P13).
2. Static: `pnpm lint`, `pnpm typecheck`, `pnpm build` (logs).
3. Unit: `pnpm --filter @kamito/shared test`, `--filter @kamito/competition-engine test`, `--filter @kamito/ranking-engine test`, `--filter @kamito/ui-tokens test`, `--filter @kamito/worker test`, `--filter @kamito/client test`, `--filter @kamito/admin test`, `node --test "scripts/**/*.test.mjs"`.
4. API integration (real Postgres/Redis): `pnpm --filter @kamito/api exec vitest run --reporter=default --reporter=json --outputFile=<run>/api.json` — includes `cache-tags-coverage`, `permission-coverage`, all new W1/W2 specs. Native crash with no failed assertion: re-run only the file that was running, once, and report both runs; any assertion failure → route.
5. Admin browser: `NODE_ENV=test pnpm test:admin-browser` (abort if `NODE_ENV` resolves to anything else).
6. Client Playwright, production mode (same overrides as P14): build api/worker/client, then `STORAGE_DRIVER=local CSP_MODE=enforce E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist CI=1 PUBLIC_REVALIDATE_SECONDS=60 MATCHDAY_REVALIDATE_SECONDS=30 CLIENT_INTERNAL_URL=http://localhost:3001 pnpm --filter @kamito/client test:e2e --workers=1 --retries=0`.
7. Admin full-flow: `REAL_TEST_DB_LEASE=full-ui node --env-file=test-results/261128-public-account/test.env scripts/admin-full-flow.mjs desktop --run`, then `… mobile --run --skip-build`; keep `result.json`, cleanup counters, worker exit record.
8. Lighthouse: start API dist (`API_PORT=3421`) and `next start --port 3422` with the test env; seed the public world (`E2E_WORLD_FILE=<run>/world.json pnpm --filter @kamito/api exec vitest run -c vitest.playwright.config.ts test/playwright/public-world.seed.ts`); POST `/api/revalidate` with the env secret (as `global-setup.ts`); read `slug` + `playedMatchNo` from the world file; `LIGHTHOUSE_OUTPUT_DIR=<run>/lighthouse pnpm --filter @kamito/client audit:lighthouse http://localhost:3422/vi/events/<slug>/matches/<playedMatchNo>`; also the event page `/vi/events/<slug>` as control. Thresholds unchanged. Then `public-world.cleanup.seed.ts`, stop both servers, confirm ports free.
9. Postflight: `.env` hash equal; worlds/fixtures cleaned (seed cleanup exit 0, full-flow counters 0); write the report with the 6 layers kept separate (no summing of overlapping runs) and the list of new specs that each phase claimed fail on `206ec6b` (exist + pass now).

## Tests
This phase runs tests only. Gate passes when every layer is green with: 0 failed, 0 flaky, skips only those declared in specs (viewport/project/env), Lighthouse ≥ 85/90/95 on both URLs.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
sha256sum .env && echo "NODE_ENV=$NODE_ENV" && pnpm db:print-target
pnpm lint && pnpm typecheck && pnpm build
NODE_ENV=test pnpm test:admin-browser
# + steps 3, 4, 6, 7, 8 exactly as written above, each with `2>&1 | tee <run>/<layer>.log`
```

## Todo List
- [x] Preflight recorded
- [x] Static + build
- [x] Unit (8 commands)
- [x] API integration
- [x] Admin browser (NODE_ENV=test)
- [x] Client Playwright (production mode)
- [x] Admin full-flow desktop + mobile
- [x] Lighthouse match page + event page
- [x] Postflight + report

Open gate concerns (from report): (1) `error-tracking.spec.ts` describe-level skip also skips the server-hook test, so the server-hook client path is unverified (W8). (2) Lighthouse runbook step omits `API_FETCH_TIMEOUT_MS=5000` (match page 500 without it); the deployment-guide Playwright section has it, Lighthouse step not verified. (3) `next start` vs `output: standalone` warning (W8). (4) local test-DB password printed once in transcript (localhost only). (5) stray `node --test` PID 15924 from before the gate, not ours. (6) "19 new API specs fail on 206ec6b" not verified (needs base checkout).

## Success Criteria
Report shows every layer green on one tree revision (commit or diff hash recorded), `.env` unchanged, cleanup proven, and links to raw logs. Any red layer → gate not passed; status reported with the owning phase.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Native Windows crash mid-suite | M×M | Single-file re-run rule, both runs reported; never counted as pass by itself |
| Two suites writing the same DB | M×H | Strictly sequential layers; no other agent runs tests during the gate (lead pauses others) |
| Stale build used by Playwright/full-flow | M×M | Build in step 2 on the same tree; full-flow builds itself on the first run |
| `NODE_ENV` inherited wrongly | M×M | Explicit `NODE_ENV=test` + preflight echo |

## Security Considerations
Secrets only from the ignored test env, process-only; logs must not print connection strings (use `db:print-target` output only).

## Next Steps
Green gate unlocks W3 planning. Red gate: lead re-opens the owning phase; this phase re-runs from the failed layer after the fix (earlier layers re-run if the fix touched their files).

## Unresolved questions
1. Should the gate also run the new CI job on GitHub (needs a push the user must request)? Default: local CI-equivalent only.
