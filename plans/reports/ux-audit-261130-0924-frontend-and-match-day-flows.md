# UX audit — admin + client vs a real tournament day

2026-11-30 · read-only static audit (no build/dev server) · `f:\wtt` @ `206ec6b`
Effort: S ≤1 d, M 1–3 d, L >3 d. "(unverified)" = inferred from code, not run in a browser.
Not re-proved (known): files ≤200 lines; no SSE/WS (freshness = tag revalidate + Redis TTL, matchday 30 s); no check-in, umpire, payment, team events, 3rd-place.
Paths: `admin/` = `apps/admin/src/`, `client/` = `apps/client/src/`, `api/` = `apps/api/src/modules/`.

## Quick wins (S, ship first)
F03 refetch on match-day screens · F06 "Bắt đầu" as primary CTA · F09 live score shows 0–0 · F10 walkover error hidden · F13 server-side slot order · F15 round labels

## Part A — walkthrough summary

| Step | What exists | Friction | Findings |
|---|---|---|---|
| 1 Morning-of absences | Entries tab per sub-event: row/bulk "Rút" (`admin/pages/event-hub/entry-columns.tsx:103-118`, `entry-bulk-bar.tsx:37-45`); after publish API refuses (`api/entries/entries.service.ts:116-124`) → bracket-cell modal / group "Rút khỏi bảng" (`group-card.tsx:108`); match-time WO modal | 3 places, all per sub-event, no player view, bracket has no search | F12 |
| 2 Call match / LIVE | Drawer "Bắt đầu" (`admin/pages/results/match-action-bar.tsx:41-45`); public LIVE + table on cards, strip, schedule | Start optional; HQ has no per-table now/next; grid static; no "player busy elsewhere" | F04, F06 |
| 3 Score on phone | Full-screen drawer, engine validation, Enter nav, confirm modal, auto-opens next match on same table (`results-workspace.tsx:58-66`) | ~11 taps/match on iPhone; grid overflows ≤390 px; no timeout/draft persistence; 401 & Back lose draft; list never refreshes | F01, F02, F03, F11 |
| 4 Correct / WO | Amend (reason), reopen preview + step-up (ADMIN), abandon modal | Abandon error hidden behind modal; operators told "dùng Mở lại" without permission | F10 |
| 5 Spectator | SSR per request + tagged Redis cache; live/upcoming lists; per-table schedule filter | No auto-update; LIVE score 0–0; no next match on profile; no TV board; `q` search uncached, 60/min/IP | F05, F07, F09 |
| 6 Player account | `/account`: claims + registrations | Loop ends at "APPROVED": no my-matches, no links to event/profile, no schedule notice | F08 |

## Findings (ranked by match-day impact)

### F01 · HIGH · Admin results · flaky Wi-Fi, lost response, idle logout lose or obscure scores
- Evidence: `admin/api/http-client.ts:30-41` fetch has no signal/timeout → unbounded spinner on dead Wi-Fi. `results/use-match-actions.ts:52-71` one attempt, error → `problem`. Lost response after commit → retry with same `expectedVersion` → 409 → "Trận vừa được cập nhật bởi người khác" (`use-match-actions.ts:39`, `match-types.ts:89`) — wrong when it was you; data safe. Draft only in `useState` (`match-drawer-body.tsx:38`). "Lưu nháp" only when LIVE (`match-action-bar.tsx:59-63`). 401 after idle (60 min default, `docs/auth-and-rbac.md:59`) → generic alert, no re-login; AuthGate checks once (`components/auth-gate.tsx:9`); after login `?to=` reopens the match but the typed draft is gone. No offline indicator (no `online`/`navigator.onLine` in admin).
- Existing mitigation: printed match sheets (`event-hub/match-sheets-print-page.tsx`), `?match=` deep link (`results-workspace.tsx:15,21`).
- Impact: re-typed or doubted scores at the table; operators can't tell "saved?" vs "failed"; first action after lunch fails.
- Rec: (1) `AbortSignal.timeout(~20 s)` on writes. On timeout or network error, refetch the match: if version advanced and status/games match the draft, show "Đã lưu". (2) Persist draft in localStorage keyed `matchId:version`; offer "Khôi phục tỷ số đang nhập?"; clear on success. (3) Auto `save-progress` when a game completes while LIVE (also feeds F09). (4) 401 → re-login modal + retry, same pattern as `components/step-up-modal.tsx:22-33`. (5) "Mất kết nối" banner (`online/offline` + RQ `onlineManager`). (6) QR on each printed sheet → `/results?event=&match=` for paper-to-digital catch-up.
- Effort: M

### F02 · HIGH · Admin results · phone ergonomics: taps, overflow, keypad, Back button
- Evidence: grid minimums `game-score-inputs.tsx:18-20` + gap 6 (`:47`) inside 24 px padding (`match-drawer-body.tsx:104`), drawer `min(720px,100vw)` (`match-score-drawer.tsx:12`) → Bo5 needs 362 px but 342 px is available at 390 px (Bo7 needs 466 px; 360 px phones are worse). Computed, unverified: the earlier 390 px check measured document scroll only (`plans/reports/fullstack-developer-261125-phase-A9-admin-results.md:25`). The cursor moves to the next cell only on Enter (`:38-43,78`) with `inputMode="numeric"` (`:70`), and the iOS keypad has no Return key → every cell needs a tap. Inputs are the default 32 px tall (no theme override). First cell auto-focuses 80 ms after open (`:33-37`), so the Android keyboard pops up before the match starts (unverified). Filters: event select + 5 controls with fixed min widths (`results-entry-page.tsx:6,22-35`, `results-filters.tsx:7-11`) ≈ 6 rows before the first match. Drawer opens with `replace:true` (`results-workspace.tsx:25-35`) → Android Back leaves `/results`; the dirty guard only covers in-app close (`match-score-drawer.tsx:51-62`).
- Tap count (Bo5 won 3–1, iPhone, next match auto-opened): Bắt đầu 1 + 7 cell taps + ~14 digits + keyboard dismiss 1 + Xác nhận 1 + modal 1 ≈ 11 taps.
- Impact: every match, hundreds per day; wrong-cell entries; the "Ván thắng" column scrolls off screen; Back drops the draft.
- Rec: on xs, one row per game with two `size="large"` inputs. Add a quick mode: tap the game winner and type the loser's points; winner points = max(pointsPerGame, loser + winBy) from `detail.format` → ≈7 taps/match. Add `enterKeyHint="next"` and auto-advance after 2 digits. Don't auto-focus while SCHEDULED. Collapse filters on xs into a "Bàn X ▾" chip + "Bộ lọc" drawer. Push a history entry on open, or use react-router `useBlocker` while dirty (data router already in use, `app.tsx:145`).
- Effort: M

### F03 · HIGH · Admin HQ + operators · match-day screens never refresh themselves
- Evidence: `results/use-results-list.ts:51-55`, `results/match-score-drawer.tsx:33-37`, `event-hub/use-session-grid-matches.ts:7-11` set no `refetchInterval`. Only the dashboard opts in to focus refetch (`dashboard/dashboard-page.tsx:26`, `pending-matches-table.tsx:24`, `online-requests-card.tsx:37,43`, `recent-activity-card.tsx:16`). Refine's QueryClient default is `refetchOnWindowFocus:false` per an earlier review (`plans/reports/code-reviewer-261116-phase-09-ui.md:58`; not re-verified because node_modules is blocked).
- Impact: the grid shows a table as "Chưa đấu" 20 min into play; operator B still sees a match A already confirmed and finds out only at submit (F11); "Trận kế tiếp" goes stale.
- Rec: on those 3 queries, `refetchInterval: ONGOING ? 15_000 : false` (RQ pauses hidden tabs by default) + `refetchOnWindowFocus:true`. Drawer: refetch on `visibilitychange`, never overwrite a dirty draft (show a "đã đổi trên máy khác" banner). Show "Cập nhật HH:mm:ss". Note: admin polling refreshes `lastSeenAt` (only bull-board is excluded, `docs/auth-and-rbac.md:66`), so an open results page never idles out. Decide this explicitly.
- Effort: S

### F04 · HIGH · Admin HQ · no per-table "now / next" board; no busy-player or busy-table guard
- Evidence: the schedule grid is a planning board: only SCHEDULED is movable (`event-hub/session-grid-cell.tsx:79`), click = pick-to-move (`:90-93`), LIVE/OFFICIAL cells are static with no link to the drawer (`:129-131`). `/results` deep links exist only on the dashboard (`dashboard/pending-match-status.ts:36-38`), whose pending list is paginated and not grouped by table (`pending-matches-table.tsx:20-25,44`). The hub opens on "Thông tin" even while the event is ONGOING (`event-hub-page.tsx:39,86`). API `start` checks only that both sides are present and no walkover is pending (`api/match-results/match-result.service.ts:14-18,28-36`): it allows a player who is LIVE on another table, or two LIVE matches on one table.
- Impact: HQ can't answer "which table is free, who is next, who is late"; players entered in several events get called while still playing.
- Rec: add a "Bàn" view (hub tab or `/results?view=tables`) built on the existing `GET /admin/events/:id/matches?filter[sessionId]` + F03 polling. One card per table: LIVE match (since HH:mm) · next SCHEDULED with "Bắt đầu"/"Nhập" · then. Badges computed client-side (`side.players` is in the payload, `match-types.ts:5-11`): "VĐV đang đấu bàn N", "bàn trống", "chậm ~X ph" (scheduledAt vs now). Default the hub tab to schedule/board when ONGOING. Optional API: a non-blocking `warnings:['PLAYER_BUSY']` on start.
- Effort: M

### F05 · HIGH · Public · pages never update; no table/court board for a venue TV
- Evidence: event/match/info/draw/group pages are Server Components only. The 21 `'use client'` files are account, auth, nav, print and video; none refresh. The info schedule is print-oriented sheets per session/table (`client/components/schedule/session-table-schedule.tsx:27,31-80`) inside the site header/footer (`client/app/[locale]/layout.tsx:51-53`). Times shown are planned `scheduledAt` (`:55`) and drift when a table runs late; the only shift tool is editing the session start (`admin/pages/event-hub/session-form-modal.tsx:118`).
- Impact: spectators and players keep pulling to refresh; a venue TV goes stale unless staff press F5; "10:40" is wrong when a table runs 30 min late.
- Rec: an `<AutoRefresh seconds={20}/>` client island: `router.refresh()` while ONGOING and the tab is visible, back-off on error, small `aria-live=polite` "Cập nhật lúc…". Add it to overview, matches, match, draws, groups and info. Kiosk route `/[locale]/events/[slug]/board?session=`: per-table Now/Next/Then, large type, no site chrome (route group, or `body:has([data-kiosk])` CSS); while ONGOING show "sau N trận" instead of clock times. Data from the existing `getSchedule` (matchday policy, tagged, `client/lib/public-data.ts:52-54`). Rate limit: a refresh counts as a page view (only prefetch is exempt, `client/proxy.ts:53-65`), and spectators on venue Wi-Fi share one NAT IP with a 600/min default (`docs/public-site.md:403`). Raise it for match day or exempt RSC refreshes.
- Effort: M

### F06 · HIGH · Admin results → public · LIVE is optional, so "now on table X" rarely shows
- Evidence: confirm is allowed from SCHEDULED (`docs/match-results.md:40`, `results/match-drawer-body.tsx:44`). "Bắt đầu" is a secondary button; the primary is "Xác nhận kết quả" (`match-action-bar.tsx:41-45,64-68`). Inputs are enabled while SCHEDULED (`match-drawer-body.tsx:122`). Public "đang đấu · bàn X" appears only for LIVE (`client/components/matches/match-card.tsx:44-46`, `schedule/session-table-schedule.tsx:68`, `layout/results-strip-item.tsx:14`, `client/app/[locale]/events/[slug]/page.tsx:43`).
- Impact: operators skip Start → the public never shows who is on court; the dashboard LIVE vs OVERDUE split is wrong (`dashboard/pending-match-status.ts:16-19`).
- Rec: in SCHEDULED, make "Bắt đầu trận" the big primary button and lock the grid until started (or auto-start on the first completed game). Add a one-tap Start on the list row / F04 board. Keep confirm-from-SCHEDULED for walkovers and paper back-entry.
- Effort: S

### F07 · MEDIUM · Public · following a player = re-searching every time
- Evidence: the profile shows OFFICIAL results only (`api/public-players/public-player-results-where.ts:13`; `client/app/[locale]/players/[slug]/page.tsx:47-58`), with no live or next match. The only route is the matches tab `q` search: uncached (`client/lib/public-data.ts:56-61`, policy `none`) and limited to 60/min/IP (`client/proxy.ts:65`, `docs/public-site.md:404`). Private or consent-pending profiles (`api/public-players/public-players.query.ts:15`; self-created profiles are private, `docs/online-registration.md:117`) have no page at all. No follow or favourites anywhere (grep).
- Impact: parents, coaches and players can't see "when and where is my next match"; venue NAT → 429 on search.
- Rec: an "Đang đấu / Trận kế tiếp" block on the profile. New `GET /public/players/:slug/upcoming` (SCHEDULED|LIVE, matchday policy, tag `player-*`); add `player-*` to `scheduleTags`, which has none today (`api/revalidation/cache-tags.ts:83-88`). Cheap client-only "Theo dõi": localStorage player list → chips linking to the profile.
- Effort: M

### F08 · MEDIUM · Visitor account · loop ends at "APPROVED"
- Evidence: `/account` loads only claims + registrations (`client/app/[locale]/account/page.tsx:30`). The registration card shows the event name as a plain `<h3>` although `event.slug` is in the payload (`client/components/account/my-registrations-section.tsx:57-61`, `packages/shared/src/public-account-views.ts:37-41`). The approved claim name is not linked and the view has no slug (`claim-list-item.tsx:15,23`, `public-account-views.ts:10-15`). Emails go out only for decisions (`docs/online-registration.md:229-237`).
- Impact: after approval the player must go event → matches → search own name; nothing announces the draw or the first match time; private profiles have no fallback.
- Rec: a "Lịch thi đấu của tôi" section on `/account`. Session-scoped `GET /public/account/matches`, no-store: SCHEDULED/LIVE matches + recent results for claimed players, with time, table, opponent and link. Link the registration card to event/draw/players and the approved claim to the profile when public. Later: a "draw published / first match" email via the existing account-notice queue.
- Effort: M (API + client)

### F09 · MEDIUM · Public · live match shows a 0–0 big score next to real game scores
- Evidence: `save-progress` writes games but not `games1/games2` (`api/match-results/match-progress.service.ts:43-47`; admin type notes they stay null until official, `admin/pages/results/match-types.ts:28`). Public renders `?? 0` in the scoreboard (`client/components/matches/match-scoreboard.tsx:24,54`) and strip totals (`layout/results-strip-item.tsx:33`), next to per-game scores (`:17-18`).
- Impact: a LIVE match with saved games reads "0 – 0" beside "11-5 11-7".
- Rec: the API serializer derives live totals from finished games (engine `checkGame`); the client shows "–" for null instead of 0.
- Effort: S

### F10 · MEDIUM · Admin results · walkover/retired errors hidden; operator correction dead-end
- Evidence: abandon submit runs `actions.confirm(body).then(afterConfirm)` (`results/match-drawer-body.tsx:146-148`). On failure `afterConfirm` returns early (`:56-58`), so the modal stays open with no message. The error renders in the drawer under the modal mask (`:106`), and the modal has no error slot (`match-abandon-modal.tsx:30-64`). Docs say the modal closes (`docs/match-results.md:226`); the code doesn't. RETIRED: the drawer marks the partial last game red under NORMAL rules (`score-draft.ts:46-50`) although it is valid for RETIRED, and the modal doesn't list the games it sends (`match-abandon-modal.tsx:60`). Operators lack `matches.reopen` (`docs/match-results.md:83-84`) but the amend modal tells them "dùng Mở lại" (`amend-scores-modal.tsx:64-67`), and its "Mở lại" action (`:10,39`) opens a preview that returns 403 (`reopen-preview-modal.tsx:32-37`).
- Impact: walkovers are common on match day, and a failed one looks like a frozen button; wrong-winner fixes dead-end for operators.
- Rec: show `actions.problem` inside the abandon modal, as amend/reopen already do. List the games to be sent, e.g. "Sẽ gửi: 11-5, 7-3 (dở)". For operators, show "Báo quản trị viên mở lại trận #N" + copy link and hide the reopen action when `!canReopen`.
- Effort: S

### F11 · MEDIUM · Admin results · two operators: second entry silently discarded
- Evidence: the version check returns 409 → `MATCH_CONFLICT_TEXT` + "Tải lại" (`use-match-actions.ts:39`, `match-problem-alert.tsx:19`). Reload reseeds the draft from the server and drops the typed one (`match-drawer-body.tsx:90-96`). The same text appears for a self double-submit or lost response (F01). The official view has no who/when (`match-official-result.tsx:4-17`).
- Impact: with a table operator and HQ both entering, one entry vanishes and there's no way to compare when they disagree.
- Rec: a conflict panel, saved vs mine ("Đã chốt 3–0 (11-9 11-7 11-5) bởi X 10:42" vs "Bạn: …"), with "Giữ bản đã lưu" / "Sửa theo bản của tôi" (opens amend prefilled). Show `officialBy/At` in the header (API field). With F03 refetch, warn while dirty.
- Effort: M

### F12 · MEDIUM · Admin morning-of · absences/withdrawals scattered, per sub-event, no player view
- Evidence: before the draw: Entries tab → sub-event pill → search → "Rút" → confirm (`event-hub/entry-columns.tsx:103-118`, bulk `entry-bulk-bar.tsx:37-45`), repeated per sub-event. A player in 2 sub-events ≈ 9 clicks + 2 searches, then redraw. After publish the API refuses `ENTRY_IN_PUBLISHED_DRAW` (`api/entries/entries.service.ts:116-124`) with a mixed-language message ("Entry đang…", `api/entries/entry-errors.ts:6`). Then: Bốc thăm tab → pill → find the cell by eye (no search, `admin-bracket-view.tsx:44-48,67`) → modal defaults to "Thay VĐV" (`draw-entry-action-modal.tsx:33`) → switch radio → wait for dry-run → reason ≥3 chars → OK (`:95`), about 6 clicks + typing. Groups: "Rút khỏi bảng" (`group-card.tsx:108`). At match time: a walkover per match (~5 clicks each).
- Impact: a slow, error-prone morning on the busiest screen; easy to miss one of a player's sub-events.
- Rec: a "VĐV trong giải" drawer in the hub: search a player → every entry, draw slot and open match in this event with the right action per row (Rút đăng ký / Rút khỏi nhánh / Xử thua WO), via existing endpoints. Add search-highlight in the bracket view; default the radio to "Rút khỏi nhánh" when opened from the absence flow. Check-in itself is out of scope (known).
- Effort: M

### F13 · MEDIUM · Admin results (refactor: client sort should be server sort) · wrong order and "next" across pages
- Evidence: the list is fetched with `sort=matchNo:asc` (`results/use-results-list.ts:43`), then each page is re-sorted by table/slot in the browser (`:35-40,56`, `match-slot-order.ts:5-9`). "Trận kế tiếp" = first open match on the current page (`results-workspace.tsx:22`); prev/next re-sorts fetched pages (`:47-49`). The API already sorts by `orderInSession`/`scheduledAt` (`api/matches/match-query.service.ts:15`).
- Impact: a session with more matches than pageSize (6 tables × 10 = 60 vs ~20) gets the wrong order and "next" highlight; prev/next jumps around.
- Rec: server-sort `orderInSession:asc` when a table is filtered, `scheduledAt:asc` when only a session is; drop `sortBySlot` for lists.
- Effort: S

### F14 · MEDIUM · Admin refactor · mutations hand-rolled everywhere (blocks F01/F03 fixes)
- Evidence: 0 `useMutation`. 31 hand-rolled `setBusy/Saving/…(true)` in 30 files; 36 `instanceof ApiError ? … : 'Không thực hiện được'` in 29 files; 35 `showWarnings` calls. 152 `apiFetch` calls in 90 files vs Refine hooks in 33 files (21 `useTable`, 9 `useForm`). Two cache-key worlds (Refine resources vs hand keys) need manual cross-invalidation (`event-hub/use-schedule-board.ts:31-39`, `entries-tab.tsx:53-56`).
- Impact: timeout, re-login and offline handling (F01) would be patched in ~30 places; toasts are inconsistent.
- Rec: `useApiMutation({ call, successText, invalidate: QueryKey[] })` on TanStack `useMutation` → `{run, busy, problem}`, centralizing timeout/401/NETWORK_ERROR/warnings. Migrate match-day paths first (results, schedule board, entries, draw actions). Rule for `docs/code-standards.md`: Refine for CRUD lists/forms, RQ + `useApiMutation` for custom screens.
- Effort: M (incremental)

### F15 · LOW-MED · Shared refactor · round-code labels parsed twice, divergently
- Evidence: admin `roundTitle` covers F/SF/QF/Rn/GRn but not qualifying `QF-n` (`admin/pages/event-hub/draw-labels.ts:46-54`; 12 call sites, e.g. `results-match-columns.tsx:21`, `match-drawer-header.tsx:13`, `session-grid-cell.tsx:36`, `match-sheets-print-page.tsx:57`) → raw "QF-2" for operators. Client `roundLabel` covers QF-n but not GRn (`client/i18n/render-bracket-labels.ts:7-14`). Codes are generated in `packages/competition-engine/src/round-codes.ts:10-17`, which has no parser.
- Impact: operators confuse "QF-1" (qualifying final) with "QF" (Tứ kết) on sheets and in the drawer.
- Rec: `describeRoundCode(code)` in competition-engine → `{kind:'F'|'SF'|'QF'|'R',n}|{kind:'QUAL',fromFinal}|{kind:'GR',n}`; each app maps it to its own copy.
- Effort: S

### F16 · LOW · Admin refactor · list query strings hand-built despite data provider
- Evidence: `providers/data-provider.ts:7-21` builds page/pageSize/sort/`filter[]`, yet there are 23 hand-built `filter[` params in 12 files and 17 page/pageSize sites (e.g. `results/use-results-list.ts:42-49`, `match-slot-order.ts:20-22`, `use-results-event.ts:22`).
- Rec: export `adminListUrl(resource, {page, pageSize, sort, filters, q})` from the data provider and reuse it.
- Effort: S

### F17 · LOW · Admin refactor · status tags, error states, stored choices copy-pasted
- Evidence: 11 `*_STATUS_LABELS`/`_COLORS` pairs and 18 `<Tag color={X_COLORS[s]}>{X_LABELS[s]}</Tag>` sites (e.g. `results/results-match-columns.tsx:26`, `dashboard/pending-matches-table.tsx:81`, `resources/imports/import-list.tsx:74`), plus an odd `statusTag(…, Tag)` helper (`resources/content/content-labels.ts:94`). 23 `<Result status="error|warning" … Thử lại>` in 19 files. 3 copy-pasted localStorage try/catch blocks (`results/use-results-event.ts:14-20,63-69`, `use-results-schedule-filter.ts:10-25`, `use-stored-status-filter.ts:9-29`).
- Rec: `StatusMeta = Record<S,{label,color}>` + `<StatusTag meta value/>`; `<LoadError title onRetry/>`; `useStoredChoice(key, isValid)`, all in `admin/components/`.
- Effort: S

### F18 · LOW · Admin refactor · audit "Lý do" field ×6, three validation styles
- Evidence: `event-hub/draw-entry-action-modal.tsx:149-158`, `manual-tiebreak-modal.tsx:101-108`, `ranking/manual-points-form.tsx:134-141`, `ranking/ranking-points-delete-modal.tsx:80-83`, `results/amend-scores-modal.tsx:69-80`, `results/reopen-preview-modal.tsx:113-124`. Styles: state + help, Form rules, server field error.
- Rec: `<AuditReasonField value onChange min max serverError/>` + `useAuditReason(min)`.
- Effort: S

### F19 · LOW · Shared refactor · time-zone/date helpers duplicated across apps
- Evidence: admin `todayInZone` (`event-hub/schedule-types.ts:70-71`) ≡ shared `todayInTimezone` (`packages/shared/src/lifecycle-from-dates.ts:9-11`). `timeInZone` (`schedule-types.ts:74-76`) ≡ `matchTimeText` (`dashboard/pending-match-status.ts:23-26`) ≡ `ranking/ranking-board-labels.ts:39` ≡ client `formatClock` (`client/lib/format-date-time.ts:53-55`). Weekday capitalisation written twice (`results/match-when-text.ts:7-12`, `pending-match-status.ts:29-34`).
- Rec: `formatClockInZone` / `formatDateInZone(iso, tz, locale)` in `@kamito/shared`; delete the copies.
- Effort: S

### F20 · LOW · Client refactor · duplicate loaders/components, string tags, dictionaries in the client bundle
- Evidence: live + upcoming fetch/slice duplicated (`client/app/[locale]/page.tsx:45-50`, `client/app/[locale]/events/[slug]/page.tsx:38-47`), plus twin components with the same doc comment (`components/home/home-today-matches.tsx:9-23`, `components/events/event-live-matches.tsx:8-22`). Cache tags written as string literals in 6 loaders (`client/lib/public-data.ts:120-146`) although `publicCacheTags.article/video/page/home/sponsors` exist (`packages/shared/src/public-cache-tags.ts:28-35`); a typo means silent staleness until TTL. `error.tsx:4,9` and `not-found.tsx:5` import the runtime `getDictionary`, so both vi + en JSON (27 + 24 KB raw) are likely in every page's client JS (unverified, no build).
- Rec: `loadNowAndNext(slug, limit)` + a single `<NowAndNextMatches>`; tag helpers only (lint: no string tags in public-data); a tiny `error-copy.ts` {vi, en} for client boundaries.
- Effort: S

## Unresolved questions
1. Venue model: phone operator per table, or a central desk entering from paper sheets? This re-orders F02 vs F01's QR/paper path.
2. Formats on the day: Bo5 only, or Bo7 finals? Affects F02 overflow severity.
3. Should LIVE be enforced server-side before confirm (except walkovers), or only as a UI default (F06)?
4. Refine v5 QueryClient defaults (focus refetch): confirm in node_modules; reading was blocked by the scout hook here.
5. Is it acceptable that admin polling keeps sessions alive against the idle timeout on match day (F03)?
6. Spectators on venue Wi-Fi behind one NAT IP? If so, raise match-day rate limits or exempt RSC refreshes (F05/F07).
7. "My matches" privacy for consent-pending (private) players: OK to show to the claiming account only (F08)?
8. TV board public (cached, rate-limited) or admin (auth, live)? Assumed public.
