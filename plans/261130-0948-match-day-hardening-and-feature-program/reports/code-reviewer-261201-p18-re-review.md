# Re-review: P18 fix round (worktree F:\wtt-wt\p18, branch w3/p18, uncommitted)

Base review: code-reviewer-261201-p18-public-refresh-board.md (6/10, C1). This pass checks only the fixes.

## Scope / checks run
- Files: auto-refresh.tsx, [locale]/error.tsx, proxy.ts, global.css, venue-board(-model).ts(x)/.module.css, board/page.tsx, event-shell.tsx, matches/[matchNo]/page.tsx, matchday-refresh-and-board.spec.ts, support/matchday-board-world.ts, 2 unit tests.
- Typecheck 0 errors; lint 0; client unit **325/325** (55 files, with test.env).
- P18 e2e: prod `next start` (fresh build), API/worker src mode, `--workers=1`, isolated ports 3180/3181/3190, DB `kamito_tt_w1p18_test`, Redis db 4. Result: **10 passed / 4 skipped** (mobile skips are by design), 1.9 m. The 429 test **ran** (not skipped) and took 1.0 m.
- 2 scratch probes (scratchpad only, no repo edits): A, strict API-down recovery; B, error-page retry while offline. All servers stopped (ports free). Rename restored: later runs rendered lanes.
- Files < 200 lines (max: global.css 172, spec 156).

## Verdict on C1: mostly closed, one real hole left
| Path | Result |
|---|---|
| Offline at an AutoRefresh tick | Closed. `navigator.onLine` short-circuits; e2e green |
| Next server down at a tick | Closed. The probe fails, so no `router.refresh()`; back-off |
| API down (probe passes, render throws) | Closed. error.tsx retries. Probe A confirmed a real recovery **in the same document** (error heading count 0, 8 lanes) |
| 429 on the RSC request itself (probe is not limited) | Closed in effect. MPA fallback, then the 429 text page with `Refresh: <Retry-After>`, then it reloads. e2e green in Chromium |
| RSC hang / timeout | Closed. The fetch just stays pending, the next tick counts as stale, no MPA |
| **error.tsx retry while offline / server unreachable** | **Open (H1)**. Probe B: URL `chrome-error://chromewebdata/`, still there after going back online plus 400 s |
| Edge 502/503 between probe and RSC (container swap) | Residual (M1), small window |

## High
**H1. The error.tsx retry is not probe-gated.** error.tsx:32-39. The `router.refresh()` there has the same Next MPA fallback that C1 was about. A Wi-Fi drop or deploy that coincides with an error-page retry turns the board into a browser error page that never comes back. Verified by probe B. Real desktop Chrome may auto-reload net-error pages; TV browsers and Traefik 5xx HTML pages never do.

Fix: export `serverReachable` from auto-refresh.tsx and loop inside the effect.
```tsx
useEffect(() => {
  if (!live) return;
  if (Date.now() - lastAttemptAt > FORGET_AFTER_MS) attempts = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const attempt = async () => {
    lastAttemptAt = Date.now();
    attempts += 1;
    if (!(await serverReachable())) { if (!stopped) timer = setTimeout(attempt, nextDelayMs(RETRY_PERIOD_SECONDS, attempts)); return; }
    if (!stopped) startTransition(() => { router.refresh(); reset(); });
  };
  timer = setTimeout(attempt, nextDelayMs(RETRY_PERIOD_SECONDS, attempts));
  return () => { stopped = true; clearTimeout(timer); };
}, [live, error, reset, router]);
```
Add an e2e case: API down, then go offline before the retry, then back online, then the board returns.

**H2. The recovery e2e's final assertion is vacuous.** spec:92 + :154. `board(page)` is `main[data-kiosk] h1`, and the kiosk error page renders exactly that (`<main data-kiosk><h1>Đã có lỗi…`). The test would pass if the page never left the error state. That explains the 492 ms runtime. The behaviour itself is correct (probe A), but the test does not prove it. Fix: after the restore, `await expect(page.getByRole('heading', { name: 'Đã có lỗi khi tải trang' })).toHaveCount(0)` and `await expect(page.locator('main[data-kiosk] [data-board-table]')).toHaveCount(BOARD_TABLES)`. Optionally keep a `window` marker to assert a soft (same-document) recovery.

**H3. The table-rename fault injection is unsafe outside `--workers=1`.** spec:141-151.
- The local default is `workers: 2` (playwright.config.ts). CI uses `--workers=1` (ci.yml:286). Under 2 workers, schedule.spec, event-pages, match-filter-debts and players read sessions through the same API, and they get 500s for the rename window. That window is up to about 15 s when the error heading is slow, so those specs flake randomly.
- `ALTER TABLE … RENAME` takes ACCESS EXCLUSIVE. It queues behind any open transaction (API, worker, ranking jobs), and while it waits it blocks every later reader of that table. With no `lock_timeout`, that can stall the whole API.
- If the run is killed (Ctrl+C, worker teardown on a timeout, OOM on this 12 GB box) inside `try`, the schema stays renamed. global-setup only reseeds (`public-world.cleanup.seed.ts` / `public-world.seed.ts`), it never resets the schema. The next run, and any other agent on that DB, then fails on "relation does not exist" until someone fixes it by hand.

Safer, concrete, within the current stack: a **path-scoped fault proxy** used only by the Next server.
- `tests/e2e/support/api-fault-proxy.ts` (about 40 lines, `node:http`): a transparent forward to `http://localhost:${API_PORT}`, with headers including the SSR secret passed through. In-memory rules come from `POST /__fault {pathIncludes, status, ttlMs}` and `DELETE /__fault`. Each rule auto-expires.
- playwright.config.ts: start it as a webServer entry (or in globalSetup) on `API_FAULT_PORT`. Pass `API_INTERNAL_URL: http://localhost:${faultPort}` **only in the Next server's env**. `process.env.API_INTERNAL_URL` stays on the real API, so test-side admin calls and the API/worker are unaffected.
- The test sends `POST /__fault {pathIncludes: '/public/events/' + seeded.slug + '/schedule', status: 500, ttlMs: 60_000}`, then removes the rule in `finally`.
- Result: no DDL, scoped to the fixture's own slug (safe under 2 workers), and it fails safe on a crash (TTL, and the process dies with the run). It also exercises a real upstream 5xx, which is what `publicGet` sees in production.

Interim fix if the rename stays:
- `test.skip(testInfo.config.workers > 1, 'renames a shared table')`.
- `SET lock_timeout = '2s'` before the ALTER, in the same transaction.
- A self-heal in `beforeAll`/global-setup: if `to_regclass('"EventSessionTable"') IS NULL AND to_regclass('"EventSessionTable_p18"') IS NOT NULL`, rename it back.

## Medium
**M1. The window between probe and RSC request stays open for edge errors.** If Traefik returns 502/503 during a container swap after the probe succeeded, Next does an MPA navigation, Traefik's HTML error page has no `Refresh`, and the page is dead. Expected exposure is about N_tabs × (probe→RSC gap / period) per deploy, roughly a few tabs for 300 tabs. Accept and document it in the match-day runbook ("avoid client deploys during play; reload TVs after one"). Optionally add a Traefik `errors` middleware page with `<meta http-equiv="refresh" content="30">`.

**M2. The probe adds a deployment coupling, and it fails silently.** If the planned Traefik block for `/api/revalidate` is written as `PathPrefix(/api)`, or a CDN or WAF blocks or caches `/api/*`, every probe fails or returns stale data. Boards then never refresh, and nothing on screen shows it ("Cập nhật lúc" just ages). The live response has **no Cache-Control header**, which I checked on `next start`.
- Fix: add `Cache-Control: no-store` in api/health/route.ts.
- Add a deployment-guide preflight row: "`GET /api/health` must be publicly reachable on the client host, and the revalidate block must use an exact path".
- Optionally show a visible stale hint when `renderedAt` is older than 3 periods.

**M3. The error-page auto-retry also covers genuine bugs, and on every lifecycle.** `LIVE_PATH` matches every `/events/<slug>/**`: COMPLETED and UPCOMING events, and also `/events/calendar`, because `calendar` matches `[^/]+`. A deterministic render bug makes each open tab retry every 5 min ±20 % forever. Load is negligible (1 counted view per 5 min per tab). Each retry remounts with a new `error` object, so `reportClientError` fires each time: about 12 reports per tab per hour, or about 3,600/h for 300 venue phones. Fix: report once per pathname per module lifetime, or report only `attempts === 0`. Excluding `calendar` in the regex is optional.

## Low
- `attempts` is never reset after a successful recovery, only after 15 min without an attempt. A second blip within 15 min starts at 120 s instead of 30 s. One fix is to export `resetErrorRetry()` and call it from AutoRefresh on mount. The counter is per tab (per JS realm), and an MPA reload resets it, so there is no cross-tab problem.
- auto-refresh.tsx:63-66: if the tab is hidden while a probe is in flight, `schedule()` re-arms the timer, so it keeps refreshing in the background until the next visibility event. Guard with `if (stopped || document.hidden) return;` in `schedule`.
- After an offline spell the next try can be up to 5 min away. An `online` listener that ticks at once would make TVs recover in seconds.
- The strip test's `finally` writes `false` and does not restore the original value. It is harmless in the seeded world.

## Item checks requested
1. Covered in C1 table, H1, M1, M3. `Refresh` scope is OK:
   - It is set for GET 429s only. `fetch` (RSC refresh) ignores `Refresh`.
   - Prefetches bypass the limiter (proxy.ts:54-55). `/api/*` is excluded by the matcher. The sitemap 429 branch has no `Refresh`. HEAD and POST are unaffected.
   - Bots get 429 + `Refresh` to the same URL: no indexing impact, and at worst 1 request per Retry-After.
2. Kiosk CSS is OK. Only venue-board.tsx and error.tsx on the board path set `data-kiosk`, so `body:has([data-kiosk]) > section` cannot hit other pages. The e2e seeds the strip and asserts it hidden.
3. See H3.
4. `/api/health` is OK on cost: the handler is trivial (no I/O, `force-dynamic`), the matcher excludes it (no limiter, no CSP work), and the client sends `cache: 'no-store'`. That is about +1 tiny request per tick per tab, about 10 req/s at 300 tabs. It still needs a no-store response header (M2).
5. Typecheck/lint clean. All files < 200 lines.

## Also verified
- The layout's site-config and strip fetches `.catch()`, so API outages land in `[locale]/error.tsx` and no `global-error.tsx` is needed. `publicGet` throws on non-OK, so the result is the error boundary, not `notFound`.
- LIVE matches are all shown, with queue `matchesAhead = live + index`. Session-pick rules and the roomy/compact density modes are unit- and e2e-covered (8 tables fit 1920×1080). The board refreshes on every lifecycle (old M3 fixed).
- The visibility return is gated to half a period (old M2 fixed). The dedicated board fixture no longer mutates `world.longEvent` (old I5 fixed), and cleanup tolerates a half-built fixture.

## Score: 8/10
C1 is fixed for every AutoRefresh path, and the 429 and API-down recoveries really work. H1 leaves one reproducible dead-end, on the error page itself. H2 means the API-down test does not prove what it claims, and H3 is a test-infra hazard for local parallel runs.

## Unresolved questions
1. Should `/api/health` (or a dedicated `/api/ping`) be the documented public probe? Ops must know not to block it.
2. Is a fault proxy acceptable test infra, or should H3 use only the interim guards?

**Status:** DONE_WITH_CONCERNS
**Summary:** C1 is closed for all AutoRefresh paths (offline, 429 via Refresh, API down verified with a strict same-document probe), but the error.tsx retry is not probe-gated and still dies offline (reproduced). The recovery e2e's last assertion is vacuous, and the table-rename fault injection is unsafe under local workers=2. Score 8/10.
**Concerns/Blockers:** H1 (gate the error.tsx retry with serverReachable), H2 (strengthen the recovery assertion), H3 (replace the rename with a path-scoped fault proxy, or add the workers=1 skip + lock_timeout + self-heal).
