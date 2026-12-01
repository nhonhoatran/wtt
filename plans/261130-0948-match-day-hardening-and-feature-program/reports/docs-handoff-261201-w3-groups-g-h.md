# Docs hand-off — W3 groups G and H (P16, P17, P18, P21)

Collected by the lead from implementer and reviewer reports; for the docs-manager pass. Do not invent behaviour beyond this list; verify against code on main.

## P16 cache tags, single-flight, load run (a9395a4)
- `docs/cache-revalidation.md`: lifecycle tag set for match start/unStart/saveProgress = schedule, draw, groups?, match…, `results-strip`, player… (no `event-<slug>`; event header counts OFFICIAL only); new `players-list` tag (player.create + imports); schedule writes emit player tags; per-process single-flight keyed by cache generation + 2 s micro-cache (max 500) when Redis is down.
- `docs/code-standards.md:431,440`: Postgres 57014 now maps to 503 `DB_BUSY_RETRY` + `Retry-After: 2` (was 409).
- `docs/deployment-guide.md:265`: API `statement_timeout` default 15 000 ms (worker 0; `API_DB_STATEMENT_TIMEOUT_MS=0` disables). Load runbook: `pnpm test:load:matchday` (refuses non-`_test` DB; k6 via `grafana/k6` in WSL, reaches Windows services via WSL gateway IP; `--report=` needs a Windows-style path). Deploy client together with or before API (new `players-list` tag).

## P17 HQ table board (2d93744)
- `docs/match-results.md`: start / save-progress auto-start return non-blocking warnings `PLAYER_BUSY`, `TABLE_BUSY` (scope: same event only; concurrent starts may both miss the warning); admin match list exposes `startedAt`.
- Admin guide: event hub tab "Bàn" (after "Lịch thi đấu", needs `matches.list`, default tab while ONGOING); board shows all LIVE matches per table, next match, "Chậm ~N phút" (today only), opens current/next session today.

## P18 public auto-refresh + venue TV board
- `docs/public-site.md`: `AutoRefresh` on ONGOING event pages (EventShell) and match pages (event ONGOING and match not OFFICIAL); period = matchday TTL, ±20 % jitter, back-off ×2 up to 300 s, pauses while hidden, `online` listener; each tick is gated by `navigator.onLine` + `GET /api/health` (not rate-limited, `no-store`). Segment `error.tsx` on event pages retries itself with the same gate; reports only the first error per streak.
- Board route `/[locale]/events/[slug]/board?session=`: public, cached, noindex, kiosk via `body:has([data-kiosk])` (hides skip link, header, results strip, footer; Chromium ≥105 / Safari ≥15.4); always refreshes; session pick = running now → next today → last today → next upcoming → last; `roomy` ≤4 tables else `compact` (8 tables fit 1920×1080).
- Proxy: page-limiter 429 for GET sends `Refresh: <Retry-After>` so a refused page reloads itself.
- Match-day runbook (rate limits, answer A): one open tab ≈ 2 page views/min; 300 phones behind one venue NAT ≈ 600/min = default limit. Before match day raise `public.rateLimit.maxRequests` to ~3000 in /settings (window 60 s); lower it after the event. No client deploys during play (reload TVs after one).
- Deployment-guide preflight: `GET /api/health` public and uncached on the client host; Traefik rule for `/api/revalidate` must be an exact path, not `PathPrefix(/api)`, or boards stop refreshing.

## P21 player-in-event console + check-in (4b062e5)
- `docs/draws-and-matches.md` / admin guide: hub action "VĐV trong giải" (needs `matches.list`), drawer with search (playerOptionLabel + "Đã có mặt"), entries, draw/group slots, open matches (published draws only, no voided/BYE); "Có mặt" check-in once per event (`matches.update`, audited as `event.checkIn`); withdraw actions reuse existing dialogs (withdraw only from the console).
- Match sheets: QR (80 px, top-right) encodes `<admin origin>/results?event=&match=` — print from the public admin URL, not localhost/LAN IP.
- `docs/deployment-guide.md`: migration `20261201100000_add_event_check_ins` (new table, FKs briefly lock Event/Player: deploy outside match hours); rollback `DROP TABLE "EventCheckIn"`.
- API endpoints: `GET /admin/events/:eventId/players?q=` (≥2 chars, max 20), `GET .../players/:playerId`, `POST .../players/:playerId/check-in {present}`.

## P22 phone score entry + conflict panel (ac8c08c)
- `docs/match-results.md` / admin guide: below the `sm` breakpoint the score drawer shows one row per game (large inputs, auto-advance after a complete score, `enterKeyHint`); desktop/tablet keep the grid. Optional "Nhập nhanh" (phones only): tap the game winner, type the loser's points; winner = max(pointsPerGame, loser + winBy); remembered per device (localStorage `kamito.admin.results.quick-entry`). Pasted/inserted "11-5", "11 5", "9–11", "12:10" fill both sides.
- 409 conflict panel: "Đã lưu: … · {tên} {HH:mm}" vs "Bạn nhập: …"; actions "Giữ bản đã lưu" and (OFFICIAL NORMAL result + amend permission) "Sửa theo bản của tôi" → amend prefilled; walkover/retired copy → info "Mở lại trận để sửa"; without amend permission → "Báo quản trị viên mở lại trận #N". LIVE copy: "Đã lưu tạm".
- Official view: "Chốt lúc {HH:mm} bởi {tên}" (API admin match detail adds `officialBy: {name} | null`, list items add `officialAt`). After an amend the name still shows the original confirmer (W8).
- Back/close/unload guard while a draft is dirty ("Bỏ tỷ số đang nhập?"). Results filters on phones: search + "Bộ lọc (n)" chip → bottom sheet.

## P19 player next match + follow (946941a)
- `docs/public-site.md`: `GET /public/players/:slug/upcoming` (SSR-guarded) → `{ data: { items } | null }`; null for private/inactive/unknown; LIVE always, SCHEDULED only when the event's endDate >= yesterday (UTC date); own entry must be CONFIRMED (withdrawn side sees nothing); published scope, no voided/BYE; max 3, LIVE first then scheduledAt (nulls last). Loader `getPlayerUpcoming` (tags player(slug), players, events, settings; matchday policy). Profile: "Trận kế tiếp" section before results, empty text `matches.empty.upcoming`, AutoRefresh only when a match is LIVE or scheduled today (event zone); upcoming failure falls back to the empty section.
- Follow: no login; localStorage `kamito.followedPlayers` (`{slug,name}[]`, newest first, max 20); name refreshed on each profile visit; cross-tab sync via `storage` event; button text constant "Theo dõi" + `aria-pressed` + filled style; chips "VĐV đang theo dõi" at the top of /players.

## P20 account my matches + schedule notes (85012dc)
- `docs/online-registration.md` (or the public-account doc): `GET /public/account/matches` — SsrInternalGuard + PublicSessionGuard, `Cache-Control: no-store`, user from session only; APPROVED claims only (private claimed players visible to the claimer only); public scope, not voided; up to 10 LIVE/SCHEDULED (SCHEDULED only when event endDate >= yesterday UTC and own entry CONFIRMED) then up to 5 OFFICIAL from the last 7 days; rows deduped by match id with `forPlayerIds`. `PublicClaimView.profileSlug` = public `p-<uuid>` slug, only for APPROVED claims on active public non-merged players, else null.
- `docs/public-site.md`: /account order AccountPanel → MyPlayers → "Lịch thi đấu của tôi" (match-card grid; followed chips under it) → Registrations; registration cards link to the event, approved claims to the profile; no auto-refresh; matches read failure shows `account.matches.error` while the rest still works. Schedule-change notes: per-browser localStorage `kamito.seenSchedule` (200 newest), shown once ("Đổi giờ: 10:40 → 11:10" same day, date + clock otherwise; "Đổi bàn: …" with the card's table label); nothing on first visit; no email; not cleared on sign-out.
- Client-wide: `formatMatchTime` prints `dd/MM HH:mm` in vi (was `HH:mm dd-MM`); en unchanged. Affects match cards, match table, sidebar/meta row, bracket cell (different day), session schedule, venue board.
