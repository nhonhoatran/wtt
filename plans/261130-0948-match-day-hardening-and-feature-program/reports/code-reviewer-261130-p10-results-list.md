# Code review: P10 results list refresh and server order

Worktree F:\wtt-wt\p10 (w1/p10-results-refresh-order, base 1e49206, uncommitted, 13 files +383/-49). Read-only review. DB target checked: kamito_tt_w1p10_test, NODE_ENV=test. main moved to 9fca1c0 (audit and auto-schedule files only, no overlap).

## Score: 8/10. Safe to commit: yes. Fix M1 and M2 now if cheap (one line each); M3/M4 at P11 integration and before match day.

## Checks run
- API e2e admin-match-list-order + scheduling + match-results: 31/31 pass.
- Admin typecheck/lint and API typecheck/lint: clean. Admin unit: 147/147.
- Browser results-refresh (8) + auto-schedule (4), concurrency 1: 12/12 pass.
- Own Playwright probe (scratch, real /results on vite dev): request log with abort events, plus a faked hidden/visible tab.
  - ONGOING, tab hidden 60 s: 0 requests. Back to visible: 1 focus refetch. +15 s: 1 poll. Every list read carries `x-kamito-background: 1`.
  - Initial load: the plain list and next-open requests each go out twice. The first of each is net::ERR_ABORTED. Then the session list goes out once (scheduledAt:asc).
  - COMPLETED event: no interval polling, but a focus refetch fires 2 requests (list + next-open). See M1.

## Focus answers
- **Polling gate**: correct. The interval runs only while `ongoing` and there is no relogin 401. RQ's `refetchIntervalInBackground` defaults to false, so a hidden tab sends nothing (probe). The header is set only for GET/HEAD (http-client.ts:91). The server accepts it only as '1' on GET/HEAD (background-request.ts:7).
- **Stop on 401 / re-login**: a lost-session error disables both the interval and retry. The effect asks for re-login once per `errorUpdatedAt`, and the StrictMode double effect is guarded by the ref. A successful re-login calls `invalidateQueries()` (re-login-modal.tsx:111), so the stopped next-open and grid queries come back too. The browser test proves the modal appears and no list reads follow.
- **No overwrite of user state**: page, search, session/table and the open drawer are never reset by a refetch (only `resetPage` on filter change). Drawer detail lives under the separate `admin-match` key and is not polled. The table spins only for `isLoading || isPlaceholderData`. A failed poll keeps the rows and the old "Cập nhật" time.
- **API sort**: the zod regex plus the `sortable` whitelist are applied in the controller (pagination-query.ts:30-33). It is the only caller of `listForEvent`, so the computed orderBy key cannot be injected. Ties are deterministic: `orderInSession`, then `matchNo` (unique per event). The paged branch ties on `id`. The 500 cap and `truncated` are unchanged; the cut is now the first 500 by the chosen sort, and TruncatedNotice is shown. The grid default (no sort) is unchanged, and the e2e test asserts 'acbd'.
- **Prev/next across pages**: whole list means position = index+1 with row targets only, and `openRow` moves the antd page. Paged lists are unchanged. Unit and browser tests confirm "Trận 22/25" and then 23/25, with no page≠1 requests.
- **Double fetch on mount**: this is a dev-only StrictMode effect, not a production regression, and not pre-existing as the implementer's report says. P10 now reads `signal` in the queryFn. RQ 5.105 (query.js:297) cancels an in-flight fetch when the last observer leaves only if the signal was read. StrictMode's subscribe/unsubscribe/subscribe therefore aborts the first request and sends a second one. HEAD did not read `signal`, so it only called `cancelRetry` and the re-subscribe joined the running fetch: one request. Without StrictMode (production) it is one request. No fix needed.
- **Load**: each session-filtered poll runs settings(cap) + findMany (~15 IN-batched relation SELECTs) + count + `conflicts.forEvent` (event-wide scheduled-match read + settings + JS compute). That is roughly 25 SQL statements per poll, an estimate I did not measure. 20 open tabs at 15 s ≈ 1.3 req/s ≈ 35 SQL/s. Postgres handles that easily. The results list never renders `conflicts`, so that work is wasted (M4).
- **Tests are real**: real Postgres e2e (2 tests fail on HEAD per the implementer report), the real /results route in the browser with only HTTP stubbed, and pure unit tests. All files are under 200 lines (largest 133).

## Critical
None.

## Important / Medium
- **M1** `apps/admin/src/pages/results/use-results-list.ts:66`: `refetchOnWindowFocus: true` applies to every event. Refine's default is false. Scenario: a COMPLETED or DRAFT event refetches the list and next-open (2 requests) on every tab focus (probe). The spec allows focus refetch only for ONGOING. Fix: `refetchOnWindowFocus: ongoing`.
- **M2** `use-results-list.ts:65` (`fetchPage(1, …, 1)`) and `results-workspace.tsx:228` (openNext paged fallback). Both look at a single row. Scenario: a paged list (no session, or table only) whose first open row is not `ready` (for example a KO match waiting for a winner, while another sub-event's ready match comes later by matchNo). The "Trận kế tiếp" tag disappears, and after confirming a match the drawer closes instead of opening the next ready match. HEAD searched the whole page, so this is a small regression in openNext. Fix: fetch one page instead of one row (`fetchPage(1, opts)` with the default pageSize, or a fixed 10–20) and keep `firstOpenMatch`. The cost is the same single request.
- **M3** `results-workspace.tsx:18` `columnsOf = resultsColumns as (…, onOpen?) => …`: the cast is a merge-order hazard. Function types are compared bivariantly under `as`, so if P11 ships a different 3rd parameter (for example `(row) => void`), this still compiles and passes an id where a row is expected. P11's worktree has not touched `resultsColumns` yet (still 2 params). Fix: whoever merges second removes the cast and calls `resultsColumns(tz, nextId, setOpenId)`. Add this to the P11 integration checklist.
- **M4** `apps/api/src/modules/matches/match-query.service.ts:83-85` (not changed by P10, now polled): every session-filtered list computes event-wide conflicts. The results list polls it per operator every 15 s and never shows conflicts. Fix (W3 P16 or a small follow-up): an `include=none` / `includeConflicts:false` option for the results list. The grid keeps conflicts.

## Minor
- `apps/admin/src/pages/event-hub/use-session-grid-matches.ts:54`: on a lost session the grid stops polling silently. There is no re-login modal, the default retry=3 sends 3 more 401s with backoff, and the stale grid has no hint (session-grid.tsx:31 now hides errors once data exists). The next HQ write gets the modal through use-api-mutation, so this is acceptable. Optional: `retry: (n, e) => !lostSessionCode(e) && n < 3` as in the list.
- `use-session-grid-matches.ts:36` imports `lostSessionCode` from the results hook module, which pulls the results-list module graph into event-hub. Move it to a tiny `pages/results/lost-session-code.ts`. P04's api/** is off-limits, and the order file must stay import-free.
- `use-results-list.ts:65,74`: every list read is sent as background, including user-driven filter changes (deviation 6, per spec). An operator who only browses the list does not extend the idle window. Optional: mark only refetches of a key that already has data as background (`client.getQueryState(queryKey)?.dataUpdatedAt`).
- `results-workspace.tsx:190`: in a whole, truncated list, navigation `total` is the server total (for example 612) while only 500 rows can be reached. The notice explains it, so this is cosmetic. Could use `rows.length`.
- `results-filters.tsx:40`: "Cập nhật" uses the device timezone rather than the event's. That is fine for a wall-clock "last refreshed" label; just noting it.
- The `nextOpen` key includes `pageSize`, which it does not use (harmless cache split). Next-open also runs for non-ONGOING events, where it is useless but harmless.
- Test gaps: the page follow across a page boundary is not asserted (row 21 → prev → A20 visible, page 1 active). Grid live polling (interval, background header, stop while picked) has no browser test. Focus refetch is not tested.

## Positive
- The API change is minimal, the default order is preserved for the grid, and the e2e test checks the whitelist with a 400.
- Removing `sortBySlot` and `order` puts all ordering on the server, with one source of truth across the list, navigation and next.
- `lostSessionCode` plus the `retry` guard: no retry storm on 401, polling resumes after re-login through the global invalidate.
- The browser test holds the second poll in flight to prove there is no spinner, and checks the header on both reads.

## Unresolved questions
1. Should the grid open the re-login modal itself on a polled 401, or is a silent stop until the next write acceptable for HQ?
2. M4 timing: fix now (the results list is the new high-frequency caller) or wait for W3 P16?

**Status:** DONE_WITH_CONCERNS
**Summary:** P10 is correct on polling gate, 401 stop, server order and cross-page navigation; all specified tests pass (31 e2e, 147 unit, 12 browser) and the probe confirms hidden tabs send nothing; mount double-fetch is a dev-only StrictMode artifact of consuming `signal`.
**Concerns/Blockers:** M1 focus refetch on non-ONGOING events; M2 single-row next-open lookup loses "next" when that row is not ready (small openNext regression on paged lists); M3 `columnsOf` cast must be removed at P11 merge; M4 conflicts computed on every polled session list.
