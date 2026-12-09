# Phase 18 — Public auto-refresh, venue TV board and match-day rate limits (Group H)

<!-- Updated: Validation Session 2 (2026-12-01) - user: TV board public + cached, one grid of all tables, clock time + "Sau N trận" while ONGOING, header/footer hidden via body:has([data-kiosk]); rate limits = A (no limiter code, runbook raises public.rateLimit.maxRequests to ~3000 on match day); refresh period = matchday TTL -->

**Status: completed (c6ca751)**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-18-public-auto-refresh-venue-board-and-rate-limits.md`
Blocked by: Group G (P16: narrowed tags + single-flight keep refresh load bounded). Parallel with: P17, P21. **Sole owner of the client dictionaries in Group H.**

## Related Code Files (file ownership, this phase only)
- **Create (client):**
  - `apps/client/src/components/common/{auto-refresh.tsx, auto-refresh.module.css}`;
  - `apps/client/src/app/[locale]/events/[slug]/board/page.tsx`;
  - `apps/client/src/components/schedule/{venue-board.tsx, venue-board.module.css, venue-board-model.ts}`;
  - `apps/client/tests/unit/{venue-board-model.test.ts, auto-refresh-timing.test.ts}`;
  - `apps/client/tests/e2e/matchday-refresh-and-board.spec.ts`.
- **Modify (client):** `apps/client/src/components/events/event-shell.tsx`, `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `apps/client/src/app/[locale]/global.css` (kiosk + print rules), `apps/client/src/i18n/{vi.json, en.json}`
- **Conditional (rate-limit answer B/C):** `apps/client/src/proxy.ts`, `apps/client/src/lib/public-rate-limit.ts`, `packages/shared/src/public-site-settings.ts`, `apps/client/tests/e2e/rate-limit.spec.ts`
- **Delete:** none.
- **Must not touch:** `lib/public-data.ts`, `lib/api-client.ts` (P16, done; read only), `components/schedule/session-table-schedule.tsx` (read only), `app/[locale]/layout.tsx` (CSS kiosk, not a route group), `players/**`, `account/**` (P19/P20), API, admin, `docs/**`.

## Context Links
- UX audit F05 (`ux-audit-…:50-54`), Q6/Q8 (`:147-149`). W3 checklist `ui-consistency-checklist-w3.md` §(B) B1 lines 30-36, B2 lines 38-46, blocking item 5, Q1/Q2/Q3, copy row B.
- Event tabs all render through `EventShell` (`components/events/event-shell.tsx:18-29`), which has `event.lifecycle`. Match detail does not use EventShell (`matches/[matchNo]/page.tsx:61`, `<main id="content" className="container">`); its payload has no lifecycle → refresh while `m.status !== 'OFFICIAL'`.
- Schedule data `getSchedule(slug, '?session=')` (`lib/public-data.ts:52-54`; API `public-competition/public-schedule.query.ts:22-75`, per session → tables → matches ordered by `orderInSession`). Existing per-table view `components/schedule/session-table-schedule.tsx:31-80`.
- Layout always renders header/footer (`app/[locale]/layout.tsx:51-53`); print already hides chrome in `global.css:126-163`.
- Rate limit: settings-driven (`docs/public-site.md:409-431`; `public.rateLimit.maxRequests` default 600/60 s, range up to 100 000); a `router.refresh()` is a non-prefetch GET → counts as a page view (`proxy.ts:53-55`); config cached one matchday TTL (`lib/public-rate-limit.ts:19-29`).
- Matchday TTL `serverEnv.matchdayRevalidateSeconds()` (`lib/server-env.ts:24`, `lib/cache-policy.ts:10-12`).

## Overview
Priority P1 (HIGH). Effort M (~2 d).
- Pages of an ONGOING event refresh themselves while the tab is visible.
- A kiosk route `/[locale]/events/[slug]/board?session=` shows per table "Đang đấu / Tiếp theo / Sau đó" in TV-sized type, without site chrome.
- The venue NAT problem gets a documented match-day limit (default), or a code change if validation picks B/C.

## Key Insights
- **One placement covers six tabs:** `EventShell` renders `<AutoRefresh>` under the tab bar when `lifecycle === 'ONGOING'`. The match page adds it itself.
- **Period = matchday TTL** (checklist Q3 default): refreshing faster than the cache only adds requests. The server passes it as a prop, because client code cannot read server env.
- **Jitter ±20 %** spreads a venue's refreshes. Pause while `document.hidden`; refresh once on return. On error, back off ×2 up to 5 min.
- `router.refresh()` does not report failures, and an extra probe request would add load. So the island shows "Cập nhật lúc" from a server-rendered `renderedAt` prop, which changes on each successful refresh. If it has not changed one period after a refresh, the island counts a failure and backs off.
- **Board data** = existing `getSchedule` (matchday, tagged). "Sau {n} trận" = count of LIVE + SCHEDULED matches ahead on the same table. Pure model, unit-tested.
- **Kiosk** = `body:has([data-kiosk]) > header, body:has([data-kiosk]) > footer { display: none }`, the print mechanism. Header still renders server-side (strip fetch is cached); accepted cost.
- **Rate limit math:** one refresh per 30 s = 2/min per open tab. 300 phones behind one NAT = 600/min, exactly today's limit. Default answer A: runbook "raise `public.rateLimit.maxRequests` to 3000 in /settings on match day". The limit is per IP, so other visitors are unaffected. The island honours 429 `Retry-After`, because back-off triggers on a stale `renderedAt`.

## Requirements
Functional
- `<AutoRefresh periodSeconds renderedAt timeZone locale label />`: `'use client'`; `useRouter().refresh()` on a jittered timer while visible.
  - Line `<p role="status" className="result-count">` "Cập nhật lúc {HH:mm}" via `formatClock`.
  - Hidden in print.
  - Not rendered when the event is not ONGOING.
- Event tabs (overview, matches, draws, groups, players, info) and the match page refresh as above.
- Board route:
  - `?session=` must be a listed session code; otherwise the first session of today, otherwise the first session; no session → `EmptyState`.
  - `noindex`; `<main id="content" data-kiosk>`.
  - Per table: `<section>` with the table name heading; rows Now (LIVE, `LiveBadge variant="deep"`), Next, Then; players via `SidePlayers`, placeholders via `sideSourceLabel`.
  - Time: `formatMatchTime` plus, while ONGOING, "Sau {n} trận".
  - Navy surface tokens (`--color-data`, `--color-surface`, `--color-live`); large sizes as named custom properties in `venue-board.module.css`.
- i18n keys (vi/en), names indicative: `common.updatedAt` ("Cập nhật lúc {time}" / "Updated {time}"), `board.title`, `board.now`, `board.next`, `board.then`, `board.afterMatches` ("Sau {n} trận"), `board.sessionPending`.
- Rate limits: answer A = no code; add the runbook text to this phase's docs hand-off. Conditional B = separate `refresh` bucket for non-prefetch GETs carrying `RSC: 1`, with a new setting `public.rateLimit.refreshMaxRequests` (default 3000). Conditional C = no limiter change, raise the default `maxRequests` to 3000.
Non-functional: no new dependency; no client-side API calls (data stays SSR); files < 200 lines; Lighthouse event/match stays ≥ 95 a11y.

## Architecture
```ts
// components/schedule/venue-board-model.ts (pure)
export interface BoardRow { match: PublicMatchCard; matchesAhead: number }
export interface BoardLane { table: PublicTable; now: BoardRow | null; next: BoardRow | null; then: BoardRow | null }
export function boardLanes(session: PublicSchedule['sessions'][number]): BoardLane[]; // OFFICIAL skipped; order as served
export function pickBoardSession(schedule: PublicSchedule, requested: string | null, today: string): string | null;
// components/common/auto-refresh.tsx
export function nextDelayMs(periodSeconds: number, failures: number, random = Math.random): number; // jitter + back-off, unit-tested
```
Data flow: TV/phone tab → timer → `router.refresh()` → RSC GET → proxy (rate limit) → page → `publicGet` (Redis + single-flight) → API only on a miss.

## Implementation Steps
1. `nextDelayMs` + unit test; `auto-refresh.tsx` (visibility listener, timer cleanup, `renderedAt` change detection, back-off).
2. `event-shell.tsx`: render the island under `PillNav` when ONGOING; `renderedAt = new Date().toISOString()` from the server; period from `serverEnv.matchdayRevalidateSeconds()`.
3. Match page: same island when `m.status !== 'OFFICIAL'`.
4. `venue-board-model.ts` + tests; `venue-board.tsx` + CSS; board `page.tsx` (metadata `robots: { index: false }`, `generateMetadata` title "{event} · Bảng thi đấu").
5. `global.css`: kiosk hide rule; print hides `.auto-refresh`-line.
6. Dictionaries (vi + en; `tests/i18n-keys.test.ts` parity).
7. Rate limits per validation answer (A default: docs hand-off only).
8. E2E + ui-consistency verifying (desktop 1440, mobile 390, TV 1920×1080 screenshot).

## Tests (F = must fail on HEAD)
- Client unit `venue-board-model.test.ts` **F (new)**:
  - lane order follows `session.tables`; now = LIVE;
  - next/then skip OFFICIAL; `matchesAhead` counts LIVE + earlier SCHEDULED;
  - unknown `?session=` → today's first session.
- Client unit `auto-refresh-timing.test.ts` **F (new)**: jitter within ±20 %; back-off doubles to a 300 s cap; reset after success.
- Client e2e `matchday-refresh-and-board.spec.ts` (prod mode, self-seeded world, desktop + mobile):
  - **F** an ONGOING event page shows "Cập nhật lúc". After an admin save-progress through the API and `page.clock` advanced one period, the page shows the new live total without reload.
  - **F** `/vi/events/<slug>/board` renders lanes, no site header/footer visible, noindex meta.
  - A COMPLETED event page renders no status line.
  - axe: 0 violations on the board.
- Regression: `event-pages`, `schedule`, `rate-limit`, `accessibility`, `site-chrome-and-seo` specs; client unit; Lighthouse match/event.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test
E2E_NEXT_MODE=start E2E_API_MODE=dist E2E_WORKER_MODE=dist pnpm --filter @kamito/client test:e2e --workers=1 tests/e2e/matchday-refresh-and-board.spec.ts tests/e2e/event-pages.spec.ts tests/e2e/schedule.spec.ts tests/e2e/rate-limit.spec.ts tests/e2e/accessibility.spec.ts
node apps/client/tests/performance/lighthouse-audit.mjs   # event + match routes
```
Client e2e uses the shared `_test` DB: do not overlap with P17/P21 API e2e runs (lead sequences them).

## Todo List
- [ ] F tests red on HEAD (recorded)
- [x] AutoRefresh + placement (EventShell, match page)
- [x] Board model, route, kiosk CSS
- [x] Dictionaries
- [x] Rate-limit answer applied (A: docs hand-off)
- [ ] E2E, Lighthouse, ui-consistency verifying

## Success Criteria
- On an ONGOING event, a saved game appears on an open page within one matchday TTL + jitter, with no user action.
- A TV on `/board` runs for hours without input. It shows the current LIVE match per table and the next two, and recovers by itself after a network drop.
- A completed or upcoming event renders exactly as before (no island).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Venue NAT hits 600/min → 429 for everyone | M×H | Runbook value (A) or bucket (B); jitter; back-off on stale render |
| Refresh drops scroll position or open `<details>` | M×L | `router.refresh()` keeps client state and scroll; e2e checks scroll stays |
| Refresh load on the client server | M×M | Only ONGOING + visible tabs; P16 single-flight; k6 numbers from P16 size it |
| `body:has()` unsupported on old TV browsers | L×M | Chromium ≥ 105 / Safari ≥ 15.4. Fallback: board CSS makes its own section full-viewport with `position: fixed; inset: 0; z-index` over chrome |
| Hydration mismatch from time text | L×L | Text from server `renderedAt`; client formats after mount |

## Security Considerations
- The board is public and read-only, built from data already public on `/info`.
- noindex.
- No new API surface. Rate limits stay on; answer B adds a bucket and never removes the page bucket.

## Next Steps
- Docs after H (`public-site.md`: auto-refresh, board route, kiosk CSS, match-day rate-limit runbook).
- P19 uses `AutoRefresh` on the player page.
- Rollback: revert; no data change.

## Unresolved questions
1. Rate-limit approach (A runbook / B refresh bucket / C higher default) and the match-day number.
2. TV board: public vs admin-only; many tables (> 8) → one dense grid vs rotating pages (`?tables=` filter).
3. Refresh period: default = matchday TTL (`MATCHDAY_REVALIDATE_SECONDS=30` in `.env.example:116`); confirm.

## PM sync — 2026-12-09

Implementation/test items are backfilled against its completed main commit, current source and W3 GREEN rerun (`reports/tester-261201-w3-regression-gate.md`). Historical red-on-base proof and full visual/physical criteria stay open where no complete hand-back exists. A green browser run alone does not certify keyboard/contrast/real QR/phone checks.
