# Dev-mode client e2e failures: pre-existing vs regression

Verdict: NOT a deterministic regression. Not reproducible on main (uncommitted changes) nor HEAD. Treat as dev-mode (next dev lazy compile / Fast Refresh) flakiness under load; no code change identified.

## Evidence (desktop project, default `next dev`, CI=1, ports API 3414 / client 3413 / worker health 3415, env from test-results/261128-public-account/test.env)
| Run | Tree | Scope | Result |
|---|---|---|---|
| 1 | HEAD worktree (016b4ac, detached, /f/wtt-head-check) | 4 specs, workers=1, retries=0 | 11/11 pass (2.1m) |
| 2 | main f:\wtt (uncommitted public-account changes) | same 4 specs, same flags | 11/11 pass (2.0m) |
| 3 | main | full desktop project, default workers=2, retries=0 | 62/62 pass (2.6m) |

Includes axe vi/en (24-35s each, no context destroyed), contact POST, home `?ranking=bad`, news article link navigation.

## Analysis
- H1 regression from public-account changes (layout cookies(), site-header, proxy, new routes): eliminated as deterministic cause; main passes isolated and full-suite.
- H2 pre-existing dev-mode flake: consistent. Symptoms (Execution context destroyed, ERR_ABORTED, repeated same-URL navigations, missing POST) = full reload / on-demand route compile mid-test. Known history (phase-C11 report, deployment-guide.md:80). Probable trigger in the original run: cold `.next` cache with new account/* routes compiling lazily, or machine load from concurrent agents/servers.
- Original failure cause not proven (no repro); HEAD vs main A/B showed no difference.

## Recommendation
- Keep `E2E_NEXT_MODE=start` as authoritative gate (all-pass); dev mode non-gating.
- If dev-mode stability wanted: warm key routes (incl. /vi/account/*) in global-setup before tests.
- HEAD worktree needed only `pnpm install --frozen-lockfile` + `pnpm -r --filter "./packages/*" build`.

## Cleanup
Worktree removed + pruned. Main source untouched (read-only runs; only regenerated test artifacts). Leftover scratch logs in F:\ root: head-check-run.log, main-run.log, main-full.log (names prefixed wtt-); deletion was blocked by safety check, user may delete.

## Unresolved
- Cold-cache/load hypothesis for the original failures untested.
