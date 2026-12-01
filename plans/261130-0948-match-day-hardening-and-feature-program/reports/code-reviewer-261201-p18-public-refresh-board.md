# Code review — P18 public auto-refresh + venue TV board (worktree F:\wtt-wt\p18, uncommitted, base 555cb61)

## Scope
- Files: auto-refresh.tsx/.module.css, venue-board.tsx/.module.css, venue-board-model.ts, board/page.tsx, event-shell.tsx, matches/[matchNo]/page.tsx, global.css, vi/en.json, 2 unit tests, 1 e2e spec (~340 LOC new).
- Checks run (test.env w1p18, DB `kamito_tt_w1p18_test`, Redis db 4): typecheck OK, lint OK, client unit 321/321 (3 Redis files fail only without env), P18 e2e prod (`next start`, API/worker dist, workers=1): 7 passed / 1 skipped. Lighthouse 13.6 mobile on prod. Plus 4 scratch Playwright probes (offline, 429, API outage, request counting). All servers I started were killed.

## Overall
Clean, small, on-spec code. Placement, jitter, visibility pause, cleanup, kiosk scope, noindex, tags and i18n are right. But the "self-recovering" premise is false in Next 16.4: a failed `router.refresh()` never reaches the back-off. Next either does a full-page navigation or shows the error boundary, and AutoRefresh is gone after both. A TV board dies on its first failed refresh.

## Critical
**C1. Any failed refresh permanently kills the page (TV board never recovers; 429 kills every tab behind the venue NAT).** auto-refresh.tsx:44-53, design premise in phase §Key Insights ("back-off triggers on a stale renderedAt", "honours Retry-After").
Next 16.4.5 `fetch-server-response.js:139-144,226-232`: a non-RSC or non-OK response, or a network error, falls back to an MPA navigation. `experimental.useOffline` is not set, so the offline retry branch at :216 is dead. A throwing render goes to `app/[locale]/error.tsx`, which replaces EventShell, AutoRefresh and `data-kiosk`. What the probes showed (board of the ONGOING long event, `page.clock`):
- Offline during a tick: the URL becomes `chrome-error://chromewebdata/`. It was still there after reconnecting plus 400 s.
- 429 on the RSC refresh (proxy.ts:66-69 sends text/plain): the document becomes the plain "Too many requests" page. It was still there after the limit lifted plus 400 s. The MPA retry also spends a second page view.
- API killed until Redis expiry (30 s), then one tick: the error page "Đã có lỗi khi tải trang", with the site header/footer back. It was still there after the API returned plus 400 s.
- As a result, `failures` can only grow through the visibility race (see M2), so the back-off is effectively dead code. The unit tests cover only the pure `nextDelayMs`.

Failure scenario: an API deploy or a Wi-Fi blip on match day. Every TV and open phone that ticks during the window stops updating, and someone has to walk to each TV. If the NAT reaches the limit, every venue phone switches to a text page at the same moment.

Fix (combine):
1. `error.tsx`: auto-retry with back-off (`startTransition(() => { router.refresh(); reset(); })` after 30 s·2^n, max 5 min).
2. Proxy 429 for GET documents and RSC: add a `Refresh: <Retry-After>` header, or an HTML body with `<meta http-equiv="refresh">`, so the dead page reloads itself.
3. Skip the tick when `!navigator.onLine`, or evaluate `experimental.useOffline`. It waits and retries instead of an MPA fallback, but it does not cover 429/5xx.
4. Add one e2e for each of offline, 429 and API-down recovery.

Note: real Chrome auto-reloads net-error pages once it is back online. Playwright's offline emulation does not trigger that, so the pure-offline case may self-heal on desktop Chrome. 429 and 5xx never do, and TV browsers vary.

## Important
**I1. The results strip stays on the kiosk.** global.css:127-132 hides `body > a, header, footer`, but `SiteHeader` renders `<ResultsStrip>` as a sibling `<section>` directly under body (site-header.tsx:44, results-strip.tsx:15). On match day the strip has items, so a navy strip with links shows above the board. In the e2e world the strip is empty, so the probe saw no `SECTION`. Fix: add `body:has([data-kiosk]) > section` (or give the strip a class or attribute), and assert it in the e2e with a seeded strip.

**I2. A LIVE match played out of order is mislabelled.** venue-board-model.ts:15-17. "Now" exists only if `open[0]` is LIVE. Scenario: match 1 on T1 is delayed (late player) and the referee starts match 2. The board then shows "Tiếp theo" = match 1 and "Sau đó" = match 2 with a LIVE badge, and no "Đang đấu". If the LIVE match is third, it does not show at all. Fix: `now = open.find(LIVE)`, queue = the SCHEDULED matches in order, `matchesAhead` = LIVE count + index in the queue. Unit-test it.

**I3. The default session goes stale on days with two sessions.** venue-board-model.ts:22-27. "First session dated today" keeps showing the morning session all afternoon, with every lane reading "No further matches", unless the operator edits the TV URL. On a rest day it falls back to session 1 (day 1). That breaks the success criterion "runs for hours without input". Fix: among today's sessions, pick the first with an open match, else the last of today, else the next upcoming session.

**I4. A 1080p TV fits about 3 tables.** venue-board.module.css:19 + 38-40. Measured on the 1920×1080 screenshot: head ≈ 200 px, a singles lane with Now/Next/Then ≈ 600 px, 3 columns. With 6–8 tables the lower rows fall off a screen nobody can scroll; doubles lanes are taller. The "one grid" decision needs a density step: a lane-count attribute (`data-lanes`) that lowers the size custom properties, one line per side, or dropping "Then" above 6 tables.

**I5. The e2e mutates the shared `world.longEvent` that `match-filter-debts.spec.ts` asserts on.** That spec expects "Sắp tới" as the default tab, "Không có trận nào đang đấu", and the single match at `lateDate`. matchday-refresh-and-board.spec.ts:53-61 moves that match to today, makes it LIVE and adds 3 clones in the same draw. Playwright's default is `workers: 2`, so a full-suite run can race. If beforeAll throws midway, `seeded` is undefined and nothing is cleaned up (venue, session and moved match leak). Fix: seed a dedicated ONGOING event. Also, the test revalidates by hand (:81), so the real save → outbox → worker → `/api/revalidate` path is not exercised.

## Medium
- **M1. Each refresh re-prefetches every visible `<Link>`** (Next 16 `refreshReducer` invalidates segment cache). Measured on the desktop matches page: 5 refreshes → 85 prefetch requests (about 17 per refresh), payloads 0–2.5 KB. The proxy does not count them (proxy.ts:54-55), but they are real server hits. On the board, `SidePlayers` renders a player-profile Link per player: up to 96 links with 8 doubles tables. Fix: render names without links on the kiosk (or `prefetch={false}`).
- **M2. Each return to visibility refreshes at once, with no minimum interval** (auto-refresh.tsx:54-58). 10 toggles → 4 refreshes + prefetches = 30 requests. A toggle while a refresh is in flight also bumps `failures` (false back-off). Fix: skip the tick if the last one ran less than period/2 ago.
- **M3. Gaps in where the island renders.**
  - A board opened while the event is UPCOMING (TV set up the evening before) has no island, so it never starts refreshing when the event turns ONGOING. Fix: always refresh on the board and show "Sau N" only while ONGOING.
  - The match page refreshes SCHEDULED matches of UPCOMING and COMPLETED events forever. The spec accepted this; low cost.
- **M4. The board EmptyState fails contrast** (#404040 on #0f285d = 1.36:1, Lighthouse a11y 94 on the board). venue-board.tsx:65. Use a board-styled empty line, like `.pending`.
- **M5. Screen readers keep hearing the update line.** `role="status"` announces "Cập nhật lúc HH:mm" on every event page whenever the minute changes (about every 30–60 s). The checklist asked for the role, but it is noisy for a line the user did not trigger. Consider a plain `<p>` or `aria-live="off"`.

## Low
- en `board.afterMatches` renders "After 1 matches" (needs a plural form). In vi, the label "ĐANG ĐẤU" and the LiveBadge "Đang đấu" repeat each other (mobile screenshot).
- The board fetches the whole multi-day schedule (all sessions, full cards). It could fetch `?session=<code>` after picking from `filters.sessions`.
- The global print rule `header { display:none }` also hides the board's own `<header>` (h1 + session) when printed.
- board/page.tsx:29 is missing a space (`requested,todayInTimezone`). The e2e uses the UTC `today`, which only matches because the fixture tz is UTC.

## Verified OK
- Jitter is ±20 % around the TTL, and the back-off formula and cap are as specced.
- No false back-off on a quiet live event. The root layout calls `connection()`, so every render is dynamic and `renderedAt` always changes. 5 refreshes in 180 s simulated.
- Timer and listener cleanup on unmount. One instance per page (EventShell is per page; the match page has no EventShell).
- `suppressHydrationWarning` covers the text node only. No client API calls.
- P16: `match.saveProgress` invalidates `schedule-<slug>` and the match tags (not the event tag). The single-flight key includes the generation. So a save shows on the next tick (≤ 36 s); the e2e confirms it in the same document.
- Load math: one refresh = one counted page view (RSC GET without a prefetch header). That is 2/min per tab. Runbook 3000 ≈ 1,500 tabs per NAT, consistent with the 300-phone estimate (600/min).
- Kiosk selector: `/vi` keeps a/header/footer visible. noindex meta is present.
- i18n parity test passes. All files < 200 lines.
- Lighthouse (mobile, prod, API_FETCH_TIMEOUT_MS=5000), ONGOING long event:

| Page | Perf | A11y | SEO |
|---|---|---|---|
| Overview | 97 | 100 | 100 |
| Matches | 98 | 100 | 100 |
| Match | 99 | 100 | 100 |
| Board (empty state) | 93 | 94 (M4) | 54 (noindex by design) |

## Recommended actions
1. C1 (error.tsx auto-retry + 429 Refresh + online check) with recovery e2e.
2. I1 strip, I2 LIVE pick, I3 session pick, I4 density.
3. I5: dedicated event for the e2e.
4. M1–M4.

## Metrics
Typecheck 0 errors; lint 0; unit 321/321; e2e 7/7 (+1 skip); Lighthouse above.

## Unresolved questions
1. Is a 3-table-visible board acceptable for target venues, or does the "one grid" decision need a density/rotation rule?
2. Should the board refresh while UPCOMING (TV set up the day before)?
3. C1 fix level: client-only (error.tsx + online check) or also the proxy 429 `Refresh` header?
