# UI-consistency checklist — W3 match-day visibility (P17–P22)

Snapshot read 2026-12-01 at `9d8ed42` (finding-patterns, joining this plan's process; no W3 phase files existed yet). If this file and the code disagree, the code wins: work the line out again.
Bounds: admin lines = `apps/admin` (entry `main.tsx` → `app.tsx`) + `@kamito/ui-tokens`, `@kamito/shared`, `@kamito/competition-engine`. Client lines = `apps/client` (`app/[locale]/layout.tsx`) + its libraries.
Themes: admin = `buildAntdTheme()` over `packages/ui-tokens/src/tokens.ts` (as W1–W2). Client = `@kamito/ui-tokens/tokens.css` (custom properties from `tokens.ts` via `build-css-variables.ts`, imported at `layout.tsx:1`) + shared classes in `app/[locale]/global.css`. The client theme has colours, radii, section/gutter spacing and the font family only — **no type or spacing scale**: sizes and gaps are px literals in CSS modules. Derived client spacing base 4 (161 of 182 `gap:` literals are multiples of 4; off-base: 6px ×13, 2px ×3, 10px ×2, 3px, 14px). Client font sizes have no convention (14px ×51, 12px ×50, 13px ×45, then 18/16/11/15/22/28/32…). No dark mode in either app (0 `prefers-color-scheme`). No `DESIGN.md`.
Levels = the decisions order: 1 as asked · 3 the page named · 4 shared piece/theme · 6 majority · 7 the reference this phase chose. Decisions from the W1–W2 checklist (packages a/b/c approved) are kept, not re-counted. Searches `[T#]` are listed at the end.

## Blocking (gaps outside UI — owners named; the UI lines below still stand)
1. **P22 conflict panel "bởi X lúc 10:42" has no source.** Admin `MatchDetail` (results/match-types.ts:15-48) carries no `officialAt`/official-by name; the DB has `officialAt`/`officialById` (packages/db/prisma/schema/draws-and-matches.prisma:149,151), written at match-result.service.ts:49. P22's API must add `officialAt` + the confirming user's display name to the admin match detail, or the panel shows the saved score without who/when.
2. **P17 "đang đấu từ HH:mm" has no source.** `MatchListItem` has no `startedAt` (match-types.ts:15-44); the column exists (auto-schedule-data.ts:15). P17 adds it to the admin match list payload, or the card shows the LIVE tag without "từ".
3. **P21 check-in has no data model and no QR piece.** No check-in field anywhere in the Prisma schema [T1]; 0 `<QRCode` and no scanner/camera code in either app [T1]. P21 owns the model + endpoint; what the QR encodes is Q2.
4. **P19 / P20 endpoints.** No `GET /public/players/:slug/upcoming` and no `GET /public/account/matches` exist (audit F07/F08). P20 must also define what a "schedule-change notice" is computed from: nothing stores a previous `scheduledAt`/table today [T1 search `previousScheduledAt|scheduleChanged|oldScheduledAt|rescheduled` over apps/packages: only an unrelated article test, publishing-processors.test.ts:21].
5. **P18 venue board without site chrome** is an architecture choice (Q2): `LocaleLayout` always renders `SiteHeader`/`SiteFooter` (app/[locale]/layout.tsx:51-53) and the client has no route groups.

## (A) HQ table board — admin, P17 (F04)
Board against **hub tab** (the project's word: `HUB_TABS`, `*-tab.tsx`, event-hub-page.tsx:29-38). Reference **schedule-tab.tsx + session-grid.tsx** (level 7, chosen: the only tab that renders one session's tables; results-workspace is imported by 2 pages but renders a row list, another kind). Tab holder counted over 7 members of 8 candidates (results-tab.tsx removed: a 7-line wrapper of ResultsWorkspace). The per-table region has one member (schedule-tab's grid), so its lines are that page's way, not a convention; each line carries its own count. Read 2026-12-01.
- [ ] where: Q2 (hub tab "Bàn" vs `/results?view=tables`). As a tab: one `HUB_TABS` entry gated like 'results' by `matches.list` (event-hub-page.tsx:76), rendering `<Flex vertical gap="middle">` as its root — 4 of 6 data tabs [T2].
- [ ] day + session pick: reuse `SessionToolbar`'s two `Segmented` pills and `?day=`/`?session=` with `defaultDay(…, ONGOING)` (schedule-tab.tsx:27-30,64-67; session-toolbar.tsx:29-32) — level 3 on the reference; no session menu/auto-schedule actions (canUpdate=false for this view, or a toolbar variant without them).
- [ ] data + refresh: **reuse `useSessionGridMatches(eventId, sessionId, live)`** by import (use-session-grid-matches.ts:14-34): 15 s poll (`RESULTS_REFRESH_MS`), focus refetch, `background: true`, 401 → `requestRelogin`. Level 4: the match-day refresh is written this way in 2 of 2 polled match screens (use-results-list.ts:61-93 is the other) [T3]. No second copy.
- [ ] "Cập nhật HH:mm:ss" after the pills, `Typography.Text type="secondary"`, from `dataUpdatedAt`, the event timezone, seconds — the results list's own line (results-filters.tsx:14-15,43; 1 file, approved W1 a1). Move `clockInZone` out of results-filters.tsx so both import it (Q1).
- [ ] one card per table, in `session.tables` order: antd `Card size="small"` with `title={tableLabel(table)}` (schedule-types.ts:56) — small cards are how the hub writes repeated per-item cards (group-card.tsx; 4+ files `size="small"` [T4]). Grid: CSS grid `repeat(n, minmax(0,1fr))` with columns from `Grid.useBreakpoint()` like group-tables-view.tsx:79-86 (mechanism), gap `token.margin` — **not** its literal `gap: 16` / `marginBottom: 12` (values; see not copied).
- [ ] card body, in order: LIVE match → next SCHEDULED → the one after. Each match line written as `MatchBody` (session-grid-cell.tsx:27-55): secondary `fontSize: token.fontSizeSM` meta "#N · code · roundTitle", two strong side names, status `Tag` from `MATCH_STATUS_COLORS/LABELS` + `timeInZone`. Level 4: the results-area status map, 3 of 3 match screens (grid cell, drawer header, results columns) vs the dashboard's own `PENDING_STATUS_*` (1 file) [T5]. Extract `MatchBody` for reuse (Q1).
- [ ] actions per match: `MatchStartButton` on the next SCHEDULED (match-start-button.tsx — the row one-tap start, W1 approved) and `<Button size="small" icon={<EditOutlined/>}>Nhập</Button>` → `resultsLink(row)` (pending-match-status.ts:36-38) like pending-matches-table.tsx:111 / results RowActions. Level 4.
- [ ] badges, client-computed: "VĐV đang đấu ở {bàn}" when a side's player is in a LIVE match on another table; "Bàn trống" when nothing LIVE; "Chậm ~{n} phút" when the next match's `scheduledAt` is past. Element `Tag`; colour: warning = `gold` (7 files, the attention tag — dashboard + "Trận kế tiếp") over `orange` (6) and `red` (3) [T6]; "Bàn trống" default Tag. Copy new (table below).
- [ ] busy-player on start: if P17 adds the API's non-blocking `warnings:['PLAYER_BUSY']`, it goes through `showWarnings` like every other write warning (write-warnings.ts; 35 calls per audit F14) — no new toast.
- [ ] loading `<Skeleton active />` (6 of 6 data tabs); first-load failure `<Result status="error" title="Không tải được …" extra={<Button>Thử lại</Button>}>` (5 of 6, sponsors-tab the other); a failed refresh keeps the board (session-grid.tsx:28-31, level 3); no tables / no matches `<Empty description=…/>` (6 of 6) [T2]. `TruncatedNotice` when `truncated` (3 files).
- [ ] not copied: group-tables-view's `gap: 16`, `marginBottom: 12` literals; session-grid-cell's drag/pick affordances (`cursor: 'grab'`, `HolderOutlined`) — the board is read + start/enter only.

## (B) Public auto-refresh + venue TV board — client, P18 (F05)
**B1 auto-refresh island** — a position no member has: no client page refreshes itself (0 `router.refresh` on timers, 0 `setInterval`, 0 `visibilitychange` [T7]). Widened: client islands are 22 `'use client'` files; nearest in kind is `print-schedule-button.tsx` (a one-purpose island inside a server page). Read 2026-12-01.
- [ ] where: `components/common/auto-refresh.tsx` (Q1), rendered by the pages the request names: event overview, matches, match detail, draws, groups, info (`app/[locale]/events/[slug]/**/page.tsx`) — only while `event.lifecycle === 'ONGOING'`.
- [ ] behaviour: `router.refresh()` every N s while the tab is visible; stop when hidden, refresh once on return; back-off after a failed refresh. N = Q3 (default = the matchday revalidate TTL, `serverEnv.matchdayRevalidateSeconds()`, cache-policy.ts:11 — refreshing faster than the cache only adds requests).
- [ ] visible sign: one line "Cập nhật lúc {time}" as `<p role="status">` — `role="status"` 6 uses in 5 files vs `aria-live` 1 [T8], majority. Time via `formatClock(iso, locale, event.timezone)` (format-date-time.ts:53, HH:mm, no seconds: the client shows no seconds anywhere). Styled with the shared `.result-count` class (global.css:47-52, muted 14px 600; 4 files) — level 4, the shared muted status line — not a new style.
- [ ] placement: directly under the event tab bar (`PillNav variant="tabs"` in event-shell.tsx:24), so every tab shows it in one place; match detail the same. Rare.md: a new role follows the existing holder in reading order.
- [ ] copy through the dictionaries: new key in `vi.json`/`en.json` (`common.updatedAt`), phrased like `rankings.updated` "Cập nhật ngày {date}" (vi.json:442).
- [ ] print: the line is hidden in print (global.css:126-163 hides chrome; add it to the same print rule or `.visually-hidden`-style class) — level 3 on global.css's print block.

**B2 venue TV board** — new route `/[locale]/events/[slug]/board?session=` against the **per-table schedule** (`SessionTableSchedule`, components/schedule/session-table-schedule.tsx, imported by info/page.tsx): the only per-session/per-table public view, same `getSchedule` data (public-data.ts). Family of one: its way, not a convention.
- [ ] holder: a page with no site header/footer (Q2), `<main id="content">` like every client page; no `EventShell`, no `PillNav`, no filters (read-only).
- [ ] surface: navy board — `background: var(--color-data)`, text `var(--color-surface)`, accent `var(--color-live)` — the two navy regions read write it so (match-scoreboard.module.css `.board`, results-strip.module.css `.strip`); `--color-live` is "only on navy/black" (tokens.ts:16-17). Level 4 (theme entries).
- [ ] per table: one `<section>` with the table name as its heading (`tableName(table, t.schedule.tableCode)`, match-display.ts), like the schedule's `.sheet` + `h4` (session-table-schedule.tsx:33-40); rows Now / Next / Then. LIVE through `LiveBadge variant="deep"` (live-badge.tsx — the project's live marker), players through `SidePlayers`, placeholders through `sideSourceLabel`. Level 4.
- [ ] times: `formatMatchTime` for planned times; while ONGOING "sau {n} trận" instead of a clock time is Q3 (audit F05 rec).
- [ ] type: large sizes are new to the project (largest today 44px player name, players.module.css:47; 32px page title). Write them as named custom properties at the board root in `venue-board.module.css` (the client keeps literals in modules; no type scale exists) — sizes on the 4 base.
- [ ] refresh: the same `AutoRefresh` island (B1); stale = its "Cập nhật lúc" line stays at the last success.
- [ ] empty: `EmptyState` with `t.schedule.empty` (empty-state.tsx; 26 uses/20 files) — level 4.
- [ ] not copied from SessionTableSchedule: `PrintScheduleButton`, `.printEvent`/`.printContext` print rows, the 4-column `<table>` (a TV is read at distance; rows Now/Next/Then).

## (C) Player page "next match" + follow — client, P19 (F07)
Player profile (`app/[locale]/players/[slug]/page.tsx`), the page changed (level 3). Its sections are counted over the page itself: 4 sections, each `<section aria-labelledby>` + `<h2 className="section-title">` (3 of 4 with an id; 12 files use the class [T8]). Read 2026-12-01.
- [ ] new section "Trận kế tiếp" (or "Đang đấu / Trận kế tiếp", copy Q3) placed **before** "Kết quả thi đấu" (after bio): level 7 — the time-relevant block first. `<section aria-labelledby="upcoming"><h2 id="upcoming" className="section-title">`.
- [ ] each match: the event link line `<p className={styles.cardEvent}><Link className="text-link" …>` then `MatchCard` — exactly as player-results-list.tsx:17-18 writes a cross-event match (level 3); `MatchCard` is the client's match piece (5 files, level 4), and it already shows LIVE via `LiveBadge` and table + time.
- [ ] empty: `EmptyState` with a new `players.profile.noUpcoming` — 2 of 2 data sections on this page show EmptyState rather than hiding (results, events; level 3). Hide-when-empty is Q3.
- [ ] freshness: P19 data uses the matchday policy (audit); the page gets `AutoRefresh` only when the player has a LIVE/SCHEDULED match today (Q3 default: yes).
- [ ] follow control: in `PlayerHero`'s `.heroSide`, after `.rankLink` (player-hero.tsx:31-33) — rare.md, the existing control keeps its place. A `<button type="button" aria-pressed>` written in `.rankLink`'s look (white 2px outline on ink, 48px, uppercase 14px/700; players.module.css:40-41) — level 3; **not** `.btn-outline` (red on white, for light surfaces).
- [ ] follow storage: first `localStorage` use in the client (0 today [T7]) — wrap reads/writes in try/catch, render the unfollowed state on the server and correct after mount (no hydration mismatch). Admin's 3 copy-pasted storage blocks (audit F17) are not a pattern to copy.
- [ ] followed chips: where they show is Q2. A `<ul>` of `<Link>` chips in the look of `.chips`/`.chip` (sub-event-chips.module.css:1-16: flex-wrap gap 8px, 3px 10px padding, `--color-border`, `--radius-button`, `--color-surface-muted`, 12px) — the client's one chip list (1 file: sub-event-chips.tsx), level 7. Moving `.chip` to a shared place is part of Q1's chips line.
- [ ] copy via dictionaries (`players.profile.*`, en + vi), "vận động viên" in headings / "VĐV" in short labels as vi.json does (no convention by count: 23 vs 20 [T9]).

## (D) Account "my matches" + schedule-change notices — client, P20 (F08)
`/account` (account/page.tsx), the page changed (level 3). Section family = its 2 sections (MyPlayersSection, MyRegistrationsSection — newest region 2026-11-29); new section follows them.
- [ ] new `components/account/my-matches-section.tsx` (Q1), placed after `MyPlayersSection` and before registrations (Q3 default) — server component unless it needs client state.
- [ ] holder: `<section aria-labelledby={id} className={styles.section}>` + `<h2 className="section-title">` + `<ul className={styles.list}>` — 2 of 2 account sections (my-registrations-section.tsx:50-58). Level 6.
- [ ] each match: `MatchCard` with the event link line above it, as on the player page (C) — level 4 over the account `.card` (the account card is for registrations/claims, not matches).
- [ ] order: LIVE + upcoming first, then recent results (audit), as one list in the server's order with no sub-headings; each card's own LIVE badge / time / result says which is which. Level 7.
- [ ] schedule-change notice: a line on the affected card, styled as the caution pill `StatusPill variant="pending"` (status-pill.tsx; `--color-warning-surface/text`, status-pill.module.css:20) with text "Đổi giờ: {cũ} → {mới}" — level 4, the project's one caution style (2 files use the tokens). Source is blocking item 4.
- [ ] registration card links: `r.event` name → `<Link className="text-link">` to the event (slug already in the payload, public-account-views.ts:37-41) — the request's F08 rec; the approved-claim name → profile link when public.
- [ ] empty: `EmptyState` with a new `account.matches.empty` (2 of 2 account sections).
- [ ] the page is per-request and private: no `AutoRefresh` here (Q3 default no); flashes stay `p role="status" className={styles.success}` (my-registrations-section.tsx:52).

## (E) Player-in-event console + QR check-in — admin, P21 (F12)
Console against **drawer over a hub page** (antd `Drawer`, 3 files [T5]). Reference **match-score-drawer.tsx** (level 7: the only drawer opened from a match-day screen; contact-message-list.tsx's drawer is a Refine list detail with literal `width={560}`). Its actions reuse the existing dialogs; no new write UI.
- [ ] opened from: a header action "VĐV trong giải" in `EventHubActions` (event-hub-actions.tsx:63-78 — the hub's header buttons, default type with icon) — level 3; Q2 offers the Entries tab toolbar instead.
- [ ] holder: `Drawer width={'min(720px, 100vw)'} destroyOnHidden`, body `padding: token.paddingLG` (match-score-drawer.tsx:13,91; match-drawer-body.tsx:144) — level 3; share the width constant instead of a second literal.
- [ ] search: `PlayerLookupSelect` (components/player-lookup-select.tsx) — the admin's player search piece; scoped to the event's players (new `scope` param, or filter client-side).
- [ ] per player, three groups in order: entries (per sub-event) → draw slots → open matches. Rows written like `pending-matches-table.tsx` / results rows (`Flex vertical` two-line cells); status tags through their existing maps (`ENTRY_STATUS_LABELS`, `MATCH_STATUS_*`).
- [ ] row actions open the existing pieces, never copies: "Rút" → `ConfirmActionButton` with entry-columns.tsx:105-113's title/content/`danger` (26 uses/22 files, level 4); "Rút khỏi nhánh" → `DrawEntryActionModal` with the radio defaulted to withdraw when opened from here (audit F12); "Rút khỏi bảng" → group-card's withdraw; "Xử thua WO" → `resultsLink(match)` into the score drawer's abandon flow. Buttons `size="small"` (W1 S9: 7 of 7 row actions).
- [ ] check-in: "Có mặt" control per player (Q2 decides QR); state shown as `Tag color="green"` "Đã có mặt" / default "Chưa điểm danh" — green is the confirmed state (`MATCH_STATUS_COLORS.OFFICIAL`, entry CONFIRMED tag, entry-columns.tsx:86).
- [ ] QR: antd 5.29 ships `QRCode` (admin package.json `antd 5.29.3`) — use it, no new library; where it prints (match sheets print page vs per-player badge) is Q2. No in-app camera scanner (none exists; phones' own camera opens the link).
- [ ] results of actions: success toasts through `useApiMutation`'s `successText` (use-api-mutation.ts, the P04 foundation), failures inline/`message.error` as each reused dialog already does; refetch the console's query after each action.
- [ ] not copied: contact-message-list.tsx's literal `width={560}` and one-line JSX; the score drawer's navigation header.

## (F) Phone score entry + conflict panel — admin, P22 (F02, F11)
Score drawer files (match-drawer-body, game-score-inputs, match-problem-alert, match-action-bar), named by the request (level 3). W1 a2 lines stand. match-drawer-body.tsx is **199 lines**: anything added must leave it (Q1).
- [ ] phone switch: `Grid.useBreakpoint()` (7 of 7 non-table responsive switches in admin [T10]); phone = `!screens.sm`, the results area's own split (results-match-columns.tsx:15-16 xs/sm; draw-process-steps.tsx:19). Level 3.
- [ ] phone layout: one row per game ("Ván n" + two inputs) instead of the column grid (game-score-inputs.tsx:55-56 grid); inputs `size="large"` (antd's theme step `controlHeightLG`; 0 uses yet, on the scale and new here [T10]); keep `inputMode="numeric"`, add `enterKeyHint="next"` (0 uses — new), `aria-label` as now (:73).
- [ ] auto-advance after 2 digits and no auto-focus while SCHEDULED (audit F02) — behaviour as asked by the rec; the existing 80 ms focus (:38-41) stays for LIVE.
- [ ] quick mode (tap game winner, type loser points) is Q3; if yes, a `Segmented` per game (the project's two-choice pill, 6 uses/4 files [T10]) over `Radio.Group` (9/8 — used for longer option sets).
- [ ] Back button: `useBlocker` while dirty, written like ranking-rules-unsaved-guard.ts:12-35 (the one guard in admin; 1 file — level 7), confirm through `useConfirmAction` with the drawer's existing "Bỏ tỷ số đang nhập?" copy (match-score-drawer.tsx:72-75).
- [ ] conflict panel: replaces the conflict `MatchProblemAlert` (match-drawer-body.tsx:145) using its `action` prop (match-problem-alert.tsx:9-10,19) — level 4, the results' error piece (3 files). Body: two lines "Đã lưu: 3–0 (11–9, 11–7, 11–5) · {tên} {HH:mm}" / "Bạn nhập: …", scores with en dash and ", " (score-draft.ts:69; W1). Actions `size="small"`: "Giữ bản đã lưu" (= today's reload, `reloadFromProblem`) and "Sửa theo bản của tôi" (opens `AmendScoresModal` prefilled; only with `canAmend`, else W1's "Báo quản trị viên mở lại trận #N" info line).
- [ ] who/when: blocking item 1; until then the "Đã lưu" line has no "· tên HH:mm".
- [ ] `MatchRemoteChangeAlert` stays for the dirty-draft refetch case (one notice per situation, W1 a2).
- [ ] values through the theme (`token.margin*`, `token.fontSizeSM`, `token.controlHeightLG`); W1 P1 removed the results files' `fontSize: 12`/`padding: 24` — do not reintroduce.

## Searches (apps/admin/src or apps/client/src as stated)
T1 `check_?in|checkedIn|checkIn` over `packages/db/prisma/schema` and apps → 0; `<QRCode|qrcode|QRCode|Điểm danh` (apps) → 0; `officialAt|officialBy` (apps/api/src/modules) → writes only, no admin serializer · T2 `<Skeleton…/>|<Result status=|<Empty\b|<SideMenuLayout|<SubEventPills|<Flex vertical gap="middle"` over the 7 hub tab files (event-info-tab loads nothing) · T3 `refetchInterval` (admin) → 6 files; match-day ones = use-results-list, use-session-grid-matches · T4 `<Card\b` 38/29 files, `<Card\b[^>]*size="small"` 5/4 (single-line only; group-card's multi-line tag missed) · T5 `MATCH_STATUS_COLORS\[` 3/3, `PENDING_STATUS_COLORS\[` 1/1, `<Drawer\b` 3/3, `useConfirmAction\(\)|<ConfirmActionButton\b` 26/22 · T6 `Tag color="gold|orange|red|volcano|processing"` → 8/7, 6/6, 3/3, 0, 1/1 · T7 (client) `localStorage|sessionStorage|router\.refresh\(|aria-live|role="status"|setInterval|visibilitychange` · T8 (client) `<EmptyState` 26/20, `className="section-title"` 16/12, `<SectionHeading` 10/6, `<StatusPill` 14/12, `<MatchCard` 5/5, `formatMatchTime\(` 9/7, `role="status"` 6/5, `aria-live` 1/1, `result-count` 4 files, `btn-outline` 5/5, `btn-primary` 11/11 · T9 `Tỷ số|Tỉ số` (admin "tỷ" 23, client "Tỉ" 3); `VĐV|vận động viên` (client vi.json 20 vs 23; admin 140 vs 4) · T10 `Grid\.useBreakpoint\(\)` 7/7, `size="large"` 0, `enterKeyHint|inputMode=` 3/3, `<Segmented` 6/4, `<Radio\.Group` 9/8, `useBlocker|beforeunload` 1 file · client CSS `gap: Npx` and `font-size: N` tallies (theme line).

## Questions for the lead (merge into the W3 validation interview)
**Wait on a person**
- **Q1 (new components and extractions, one answer; a no = written inside the page the way the project writes it now)**
  - admin `pages/event-hub/table-board-tab.tsx` + `table-board-card.tsx` (page's own files) — the board.
  - admin extract `MatchBody` from session-grid-cell.tsx:27-55 to `pages/event-hub/schedule-match-body.tsx` (used by grid + board, 2 files). No = the board copies it.
  - admin move `clockInZone` (results-filters.tsx:14-15) to `pages/results/match-when-text.ts` (results + board). No = second copy.
  - admin `pages/event-hub/player-in-event-drawer.tsx` (+ a row-list file if >200 lines).
  - admin `pages/results/match-conflict-panel.tsx` and `pages/results/game-score-phone-rows.tsx` (page's own files; drawer body is 199 lines, inputs 110). No = drawer body passes 200.
  - client `components/common/auto-refresh.tsx` (shared layer: 6 event pages + board + player page).
  - client `app/[locale]/events/[slug]/board/page.tsx` + `components/schedule/venue-board.tsx` + `venue-board.module.css`.
  - client `components/players/follow-player-button.tsx` + `lib/followed-players.ts` (+ a chips component where Q2 puts it).
  - client `components/account/my-matches-section.tsx`.
- **Q2 (placement the request leaves open; default in brackets)**
  - HQ board: [hub tab "Bàn" after "Lịch thi đấu"] / `/results?view=tables`. Hub default tab when ONGOING: [unchanged "Thông tin"] / board.
  - TV board chrome: [CSS — `body:has([data-kiosk])` hides header/footer, the mechanism global.css already uses for print] / route group (moves `LocaleLayout`, touches every page). Public vs admin-only: [public, cached].
  - Followed-player chips: [top of `/players` + a line on `/account`] / player page only.
  - Console entry: [hub header action "VĐV trong giải"] / Entries tab toolbar.
  - QR: [QR on each printed match sheet / player badge → admin console `?player=`; desk taps "Có mặt"; no in-app scanner] / player scans a venue QR and checks in from `/account` (needs P20 auth flow).
- **Q3 (what the request does not show; default in brackets)** — refresh period [matchday TTL]; TV "sau N trận" vs clock [both: clock + "sau N trận" while ONGOING]; phone quick mode [yes, xs only]; player "next match" section when empty [shown with EmptyState] and its title ["Trận kế tiếp"]; account section order [after Vận động viên, before Đăng ký]; account page auto-refresh [no].

**Proposals (answered by the plan's yes)**
- P5: group-tables-view.tsx `gap: 16` / `marginBottom: 12` → `token.margin` / `token.marginSM` while P17 is nearby (2 literals, 1 file).
- P6 (element): the board's per-table regions are `Card`s (antd renders `div`); give each `role="region"` + `aria-label={tableLabel}` so a screen reader can jump table to table — no admin card does this today (0).

**New copy for a person to read** (new unless marked reused)
| Where | vi | Nearest existing |
|---|---|---|
| A | "Bàn" (tab) · "Đang đấu từ {HH:mm}" · "Trận tiếp" · "Sau đó" · "Bàn trống" · "Chậm ~{n} phút" · "VĐV đang đấu ở {bàn}" | tab labels event-hub-page.tsx:30-37; "VĐV" admin word; conflictText phrasing schedule-types.ts:85-89 |
| A | "Cập nhật {HH:mm:ss}" · "Nhập" · "Bắt đầu" | reused |
| B | "Cập nhật lúc {time}" (en "Updated {time}") · board: "Đang đấu" · "Tiếp theo" · "Sau {n} trận" | rankings.updated vi.json:442; match.status.LIVE reused |
| C | "Trận kế tiếp" · "Chưa có trận sắp tới." · "Theo dõi" / "Đang theo dõi" · "VĐV đang theo dõi" | players.profile.* phrasing |
| D | "Lịch thi đấu của tôi" · "Bạn chưa có trận nào sắp tới." · "Đổi giờ: {cũ} → {mới}" · "Đổi bàn: {cũ} → {mới}" | account.registrations.* phrasing |
| E | "VĐV trong giải" · "Có mặt" / "Đã có mặt" / "Chưa điểm danh" · "Rút khỏi nhánh" · "Xử thua WO" | "Rút" entry-columns.tsx:105 reused; "Rút khỏi bảng" group-card.tsx:108 reused |
| F | "Đã lưu: {score} · {tên} {HH:mm}" · "Bạn nhập: {score}" · "Giữ bản đã lưu" · "Sửa theo bản của tôi" | MATCH_CONFLICT_TEXT match-types.ts:89 reused as the title |

## Cost
About 68 project files opened (several partially), about 30 search/read commands covering ~60 patterns, and 7 skill files read (finding-patterns SKILL + words.md + checklist.md, conventions SKILL + rare.md, values SKILL, decisions SKILL). No subagents. Counts are kept above; file totals are estimates.
