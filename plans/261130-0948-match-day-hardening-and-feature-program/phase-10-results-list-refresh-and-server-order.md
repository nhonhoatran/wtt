# Phase 10 — Results list refresh and server order (Group D)

**Status: completed (7691364)** · reports: `fullstack-developer-261130-p10-results-list.md`, `ui-verify-261130-p10-results-list.md`, `code-reviewer-261130-p10-results-list.md`

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-10-results-list-refresh-and-server-order.md`
Blocked by: P04 (transport + re-login), P05 (it edited `results-match-columns.tsx`; no overlap now). Parallel with P11, P12.
<!-- Updated: Validation Session 1 - user approved P1-P3: conditional steps are now required (row "Nhập" button via resultsColumns onOpen); no table-grouped view (lead) -->

## Context Links
- Audit F03 (list + grid), F13; checklist `ui-consistency-checklist.md` §a1 (+ P3 pending)
- `apps/admin/src/pages/results/{use-results-list.ts:35-56, results-workspace.tsx:22-66, match-slot-order.ts, match-navigation.ts, results-filters.tsx:16}`
- API `apps/api/src/modules/matches/match-query.service.ts:79-96`; grid `pages/event-hub/{use-session-grid-matches.ts, session-grid.tsx:81}`

## Overview
Priority P1 · pending · effort M (~1 d). Self-refreshing list and grid on match day, server-decided order, consistent "Trận kế tiếp" and prev/next.

## Key Insights (corrections to F13)
- With `filter[sessionId]` the API already returns the **whole session unpaged** (cap `schedule.sessionMatchCap`, default 500), ordered `orderInSession, matchNo`, ignoring `sort`/`page` (`listSession`). The client re-sorts that whole list (group by table), so order and `firstOpenMatch` are consistent — not per page. Real bugs: (1) `matchNavigation` computes `position = (page-1)*pageSize+index+1` with whole-list indexes → wrong on antd page ≥ 2; (2) at the list end the "page" target refetches the same whole list and wraps to its first match; (3) without a session (table only) the list is paged by `matchNo`, not play order, and "next" is per page; (4) `truncated` is ignored.
- Without an API change the session branch cannot honour `scheduledAt:asc` → own `match-query.service.ts`: honour `query.sort` in `listSession`, default unchanged for the grid.
- RQ v5 focus refetch is `visibilitychange`; `refetchIntervalInBackground` defaults false (hidden tab pauses). Per-query options override Refine's client defaults.
- Interval refetch must not spin the table (checklist: `loading={isLoading || isPlaceholderData}`).

## Requirements
- F: ONGOING event → list refetch every 15 s while visible + on focus; grid refetch every 15 s while its session is today and nothing is picked; reads sent with `background: true`; stop polling after a session 401 and open the re-login modal.
- F: sort = session+table `orderInSession:asc`, table only or session only `scheduledAt:asc`, neither `matchNo:asc` (current). No client re-sort.
- F: "Cập nhật HH:mm:ss" (dayjs, last successful fetch), last item of the filter row; failed refetch keeps old time and rows.
- NF: follow ui-consistency §a1 before UI, `ui-consistency:verifying` after; files < 200 lines.

## Architecture
Contracts used (from P04, copied):
```ts
apiFetch<T>(path, { signal?: AbortSignal; background?: boolean /* GET: header x-kamito-background: 1 */ }): Promise<T>
requestRelogin(code: string): Promise<boolean>;  isReloginCode(code: string): boolean   // apps/admin/src/api/relogin-request.ts
```
```ts
// pages/results/results-list-order.ts (pure, testable)
export function resultsSort(sessionId?: string, tableId?: string): string; // rules above
export const RESULTS_REFRESH_MS = 15_000;
// match-navigation.ts
export function matchNavigation(ids, currentId, page, pageSize, total, wholeList = false): MatchNavigation | null;
// wholeList: position = index + 1, prev/next are rows only (never page targets)
// API listSession orderBy: query.sort ? [{ [field]: dir }, { orderInSession: 'asc' }, { matchNo: 'asc' }] : [{ orderInSession: 'asc' }, { matchNo: 'asc' }]
```
- `wholeList = Boolean(sessionId)`. "Trận kế tiếp": whole list → `firstOpenMatch(rows)`; paged → extra query `pageSize=1&filter[status]=OPEN` + same filters/sort (only when status filter can contain open matches), polled like the list.
- Row navigation in a whole list also moves the antd page to the row (`Math.floor(index / pageSize) + 1`).
- `truncated` → existing `pages/event-hub/truncated-notice.tsx` above the table.
- Conditional (checklist P3, only if the user says yes): pass `onOpen={setOpenId}` as 3rd arg of `resultsColumns(timeZone, nextId, onOpen?)` (P11 adds the param and the "Nhập" button). Otherwise no change.

## Related Code Files
- Modify: `apps/admin/src/pages/results/{use-results-list.ts, results-workspace.tsx, match-slot-order.ts (delete sortBySlot, keep nextOnTable), match-navigation.ts, results-filters.tsx}`, `apps/admin/src/pages/event-hub/{use-session-grid-matches.ts, session-grid.tsx}`, `apps/api/src/modules/matches/match-query.service.ts`, `apps/admin/test/match-navigation.test.mjs`
- Create: `apps/admin/src/pages/results/results-list-order.ts`, `apps/admin/test/results-list-order.test.mjs`, `apps/admin/test/browser/results-refresh.browser.mjs`, `apps/api/test/admin-match-list-order.e2e-spec.ts`
- Must not touch: `results-match-columns.tsx`, `match-types.ts`, drawer files (P11); `schedule-status-bar.tsx` (reads the same cache, no own interval); `pages/dashboard/**` (P12); P04's `api/**`.

## Implementation Steps
1. API: honour `sort` in `listSession` (sort already whitelisted by `listRules`); e2e spec.
2. `results-list-order.ts` + tests; `matchNavigation(…, wholeList)` + tests.
3. `use-results-list.ts`: sort from `resultsSort`; `queryFn: ({ signal }) => fetchPage(page, { signal, background: true })`; `refetchInterval: (q) => ongoing && !sessionLost(q.state.error) ? RESULTS_REFRESH_MS : false`; `refetchOnWindowFocus: true`; drop `order`; next-open query for paged lists; effect: session 401 → `requestRelogin(code)` once per error.
4. `results-workspace.tsx`: `loading={matches.isLoading || matches.isPlaceholderData}`; whole-list navigation; page follow; `openNext` uses server order; TruncatedNotice.
5. `results-filters.tsx`: `Typography.Text type="secondary"` "Cập nhật {HH:mm:ss}" as last item (no `fontSize: 12`).
6. Grid: `useSessionGridMatches(eventId, sessionId, live = false)` → interval + focus only when `live`, `background: true`; `session-grid.tsx` passes `session.date === todayInZone(timeZone) && !board.picked`.

## Tests
- API e2e (real Postgres) `admin-match-list-order.e2e-spec.ts` via `createSchedulingFixture` (as `scheduling.e2e-spec.ts`): place 2+2 matches on two tables, then set `scheduledAt` (T1 09:00/09:20, T2 09:40/10:00) in the test DB; assert no sort → `orderInSession, matchNo` (grid unchanged); `sort=scheduledAt:asc` → chronological — **fails on HEAD**; table+`orderInSession:asc` → table order; table only, `scheduledAt:asc&pageSize=1&page=2` → 2nd match; whole session still unpaged.
- Unit (node --test): `resultsSort` 4 cases (**fails on HEAD**, file absent); `matchNavigation` whole list page 2 position = index+1, no page targets (**fails on HEAD**); existing 4 cases unchanged.
- Browser (`results-refresh.browser.mjs`, `/results`, Playwright routes as server, `page.clock`, 390 + 1440): list URL carries `sort=scheduledAt:asc` / `orderInSession:asc` (**fails on HEAD**: `matchNo:asc`); +15 s → second request with `x-kamito-background: 1`, table not spinning; "Cập nhật" text changes; non-ONGOING event → no interval request; 25-row session at pageSize 20, open row 22 → drawer title "Trận 22/25" (**fails on HEAD**); poll answered 401 `SESSION_IDLE_TIMEOUT` → re-login modal, no further polls.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/admin-match-list-order.e2e-spec.ts test/scheduling.e2e-spec.ts test/match-results.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
node --test --test-concurrency=1 apps/admin/test/browser/results-refresh.browser.mjs apps/admin/test/browser/auto-schedule.browser.mjs
```
(Dev worker stopped; `NODE_ENV=test`.)

## Todo List
- [x] API sort in session branch + e2e
- [x] Pure order/navigation helpers + tests
- [x] List polling, background, re-login, next-open, loading rule
- [x] Indicator, truncated notice, page follow
- [ ] Grid polling; ui-consistency verifying — NOT closed: grid not rendered in ui-verify (no screenshot); check that a drag survives a 15 s refetch. Reviewer M4 (session grid recomputes conflicts every 15 s) is in W8.

## Success Criteria
On an ONGOING event the list and today's grid refresh within 15 s without a spinner; hidden tab sends nothing; `lastSeenAt` is not extended by polls (P04 e2e proves header handling); order identical across antd pages; marked tests fail on `206ec6b`.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Polling load: whole session + event-wide conflicts per request | M×M | 15 s, visible tabs only, ONGOING only; measure p95 in the e2e log; W3 P16 may add `include=none` |
| Refetch while HQ drags a match | L×M | No polling while picked; moves are version-guarded and reload anyway |
| Order change surprises HQ (table-grouped → chronological) | M×L | As decided; table filter keeps table order |

## Security Considerations
No new routes; `sort` stays whitelisted. Background header cannot widen access.

## Next Steps
W3 P17 board builds on the same polling. Docs (after D): scheduling.md list params (`sort` honoured with `filter[sessionId]`), match-results.md refresh. Rollback: revert; API default order unchanged.

## Unresolved questions
1. Keep the table-grouped view as an option for session-only lists? Default no (YAGNI).
