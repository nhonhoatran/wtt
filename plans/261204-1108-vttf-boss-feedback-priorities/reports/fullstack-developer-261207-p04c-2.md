# Phase 04c-2 report: umpire point-scoring UI and public live score

Worktree `F:/wtt-wt/v4-04c2`, branch `v4/04c-2` (from `v4/04b` 4fca6ea). Not pushed, not merged. No schema migration, no API change. UI checklist: `ui-consistency-checklist-p04c-2.md` (written by hand from the sibling screens, `finding-patterns` was not callable).

## What was built
**Admin (`apps/admin`)**
- `pages/umpire/` (new): full-screen page `/umpire/matches/:id` (route outside `AdminLayout`, `RequireAccess matches update`).
  - `live-point-queue-storage.ts` (pure, import-free): `loadQueue` / `saveQueue` / `appendItem` / `dropSent` / `clearQueue`, 24 h expiry, corrupt -> empty, blocked storage never throws, per-match swap flag, `newClientKey` (uuid with a fallback when `crypto.randomUUID` is missing on plain http).
  - `live-point-view.ts` (pure): `foldView(state, queue)` = server state + queue through the engine's `applyItem` (moves to the next game on a game end, closes the match when decided, UNDO of a queued tap restores the earlier view, UNDO of a server-held tap is `uncertain` until sent), `tapBlock`, item builders, `undoMode`, `statusText`, `orient` (swap), `editScoreProblem`.
  - `live-point-flush-plan.ts` (pure): `planAfterError`, `backoffMs` (1,2,4,8,15 s), `asLiveState`.
  - `use-live-point-queue.ts`: one request in flight, batches of up to 50, retry with backoff, immediate flush on `online` and when the tab returns, idle background refresh every 8 s while the queue is empty, wake lock (`use-screen-wake-lock.ts`).
  - Components: side column (a whole half screen is the "+1" button, min 40 vh), toolbar (Hoàn tác / Sửa tỷ số ván / Đổi bên, 56 px), games strip, status line, edit-game modal, page, CSS module.
- `api/http-client.ts`: `ApiError.state` (the 409 body already carried `state`, the client dropped it). One field, appended constructor param.
- Desk: `match-live-point-indicator.tsx` (drawer line "Trọng tài đang bấm điểm · Ván n: a–b", polls GET live every 5 s as a background request, POINT + LIVE + points sent only; and `MatchPointScoringLink` "Bấm điểm"). Wired into `match-drawer-body.tsx` (+5 lines, 192), `match-action-bar.tsx`, `match-score-drawer.tsx`, `results-workspace.tsx`, `use-results-event.ts` (picker event carries `liveScoringMode`), board `table-board-tab.tsx` / `table-board-card.tsx` (link on the LIVE and next match).
- Event form: own card "Tỷ số trực tiếp" with the `Select`, help text, default GAME on create, form values, and a 409 `LIVE_SCORING_MODE_LOCKED` shows as a field error in the info tab (not only a toast).
- Audit label `match.point.set` already existed from 04c-1 ("Đặt tỷ số ván đang đấu"); left as is.

**Client (`apps/client`)**
- `lib/cache-policy.ts`: policy `live`, `LIVE_SCORE_TTL_SECONDS = 2`. `lib/public-data.ts`: `getLiveScore` with `tags: []` (lead decision: no tags).
- `app/api/live/[slug]/[matchNo]/route.ts`: validates `isUrlPart` and `^\d{1,9}$` (404), own poll budget (429 + `Retry-After`), `null` -> 404, upstream error -> 503, always `Cache-Control: no-store`.
- `components/matches/live-point-score.tsx` (+ model + css): poll with `nextDelayMs(3, failures)` (3 s +-20 %, doubles on failure, honours `Retry-After`), paused while the tab is hidden, stops when status is not LIVE, `aria-live="polite"` + `aria-atomic` score, reserved heights (no layout shift), one `router.refresh()` when a game ends or the status changes so the server-rendered table catches up. Own `AbortController` + timer (no `AbortSignal.any/timeout`, old iOS).
- Page: `getLiveScore` only for LIVE non-tie matches (failure hides the block); block rendered only when `mode === 'POINT'` and a game is in play. GAME events: no block, no `/api/live` request. `AutoRefresh` and the stream panel untouched. Copy `match.live.{gameLabel, updating, umpireScoring}` vi/en.

## Decisions (open options, recommended picked)
- **Poll budget**: spec said apply the page bucket in the route. Not done: a venue's spectators share one IP, default page budget is 600/min per IP, and 100 phones polling every 3 s would exhaust it and block normal page views. The route has its own fixed-window budget (`lib/live-poll-rate-limit.ts`, 1200/min per IP, in memory, fails open when its table is full). Raise/replace if you prefer the shared bucket.
- Poll period 3 s (lead decision), TV board shows no live points.
- `AbortSignal`/`randomUUID` fallbacks for old phones; wake lock best effort.
- Back guard uses the existing hook; its title/button texts are the drawer's ("Bỏ tỷ số đang nhập?", "Bỏ và rời đi") with a content line saying the taps stay on the phone and are sent when the page is opened again. Unsent taps are not deleted on leave.
- UNDO of a server-held tap while offline is refused with a message (needs the network); unsent taps can always be undone locally.
- Browser spec uses the repo's mocked-API harness (Playwright routes) with a fake points API built on the engine reducer, not the real API: matches every other admin browser spec and needs no API process. Server rules stay covered by the 04c-1 e2e specs.
- Logout does not clear the umpire queue (scores only, no PII; it is sent on the next visit or expires in 24 h).

## 04c-1 hand-off requirements, how each is met
- Queue drops its own taps once local `decided()`: such a tap is never queued (`tapBlock = decided`), `foldView` skips stale ones.
- Deciding tap after a desk reopen cannot be undone: UNDO -> `NOTHING_TO_UNDO` -> queue dropped, server state shown, message "nhờ BĐH sửa tỷ số".
- `POINT_SEQ_CONFLICT` after the drift guard: the 409 `state` shows a finished score that no game row holds -> `needsSet`, taps disabled, message "Bấm Sửa tỷ số ván", SET repairs. No auto-resync loop (a conflict clears the queue once and never resends).
- Other 409s resync from `error.state` (fallback GET), clear the queue, report the dropped count; `LIVE_SCORING_OFF/UNSUPPORTED`, `MATCH_STATE_INVALID`, 403, 404 stop with the server message.
- Public live: 2 s TTL, no tags; UMPIRE 403 `MATCH_NOT_ASSIGNED` handled as stop; switch 409 shown as field error.

## Tests
- Admin node tests (new, red on HEAD because the modules did not exist): `live-point-queue-storage.test.mjs` (9), `live-point-view.test.mjs` (12), `live-point-flush-plan.test.mjs` (8). Admin suite 330/330.
- Client vitest: `live-point-score.test.ts` (render + stop rule + parsing + poll delay + 2 s policy + poll budget). Client suite 450/450 (i18n parity included).
- Browser (written, NOT run): `apps/admin/test/browser/umpire-point-scoring.browser.mjs` (+ `umpire-point-support.mjs`) at 360 and 390: size of targets, 11 taps -> game row, offline 3 taps kept then flushed once in one batch, desk SET in between -> drop + server score, undo local/server, edit game + swap persisted, decided -> banner -> confirm; client `tests/e2e/match-live-point-score.spec.ts`: LIVE POINT match shows and follows the current game, GAME match renders no block and makes no request, route validation and `no-store`.
- Gate: see "Gate result" below.

## Browser specs for the lead
Run: `node apps/admin/test/browser/umpire-point-scoring.browser.mjs`, `pnpm --filter @kamito/client exec playwright test tests/e2e/match-live-point-score.spec.ts`.
Regression (affected files): admin `phone-score-entry*.browser.mjs`, `score-drawer-hardening`, `umpire-score-entry.browser.mjs`, `table-board.browser.mjs`, `results-refresh.browser.mjs`; client `event-pages.spec.ts` (match page), `content-security-policy.spec.ts` (`connect-src 'self'` covers the same-origin poll), admin full-flow suite (event form got a field). Then `ui-consistency:verifying` at 360x640, 390x844, 1440 desk, public 390/1440.

## Docs note for docs-manager
- `docs/match-results.md`: umpire page `/umpire/matches/:id` (columns, toolbar, undo/edit/swap, offline queue in `localStorage kamito.admin.umpire.queue.<matchId>`, 24 h, batches of 50, clientKey idempotency, conflict handling = drop queue + show server state, SET needed after drift), desk indicator and "Bấm điểm" links, event field "Cập nhật tỷ số trực tiếp".
- `docs/public-site.md`: route `/api/live/[slug]/[matchNo]` (no-store to browser, own 1200/min per IP budget, 404/429/503), policy `live` TTL 2 s without tags, poller 3 s +-20 %, stops when not LIVE or tab hidden, shown only for POINT events; key `match.live.*`.
- `docs/cache-revalidation.md`: live score is the one public read with no tags.
- Changelog: "Bấm điểm từng quả trên điện thoại trọng tài và tỷ số ván trực tiếp trên trang trận".

## Issues / concerns
- Browser specs and the visual verification are unrun (rule: lead runs).
- The live route budget is per instance memory (like the page limiter); with several client replicas the ceiling multiplies.
- On a page reload with taps still queued, the phone may show the server state plus the queue for one round trip (taps the server already applied just before the reload are counted twice until the first flush answers; the server skips them by clientKey).
- Merge note: 04b fixes will touch `match-action-bar.tsx`, `table-board-card.tsx`, `match-drawer-body.tsx`; my edits there are single lines (prop pass-through, one link, one indicator).

## Gate result
`pnpm turbo run lint typecheck test --filter '...[main]' --continue` (test env `_test` verified, `migrate deploy` added 04b's migration): lint and typecheck green; tests 22/24 tasks on the first run. The two failures were flaky: competition-engine wall-clock perf test (`group-placement-properties`, known) and worker `public-mail-processor` (real Mailpit); both green on rerun with `--concurrency=1` (5/5 tasks). API suite green (no API file changed). Admin 330 tests, client 79 files / 450 tests.

## Fix round 1 (review `code-reviewer-261207-p04c-2.md`, 7.5/10)
Step 0: merged `v4/04b` (ed0bdfa). Conflicts in `match-action-bar.tsx` and `match-drawer-body.tsx` resolved keeping both sides (`liveScoringMode` + "Bấm điểm" next to 04b's `finishedAt`/`disabled`); drawer body stays 192 lines. `migrate deploy`: nothing pending.

**Contract (04c-1 files, small):** `AdminLiveState.recentKeys: string[]` (+ `LIVE_RECENT_KEYS_MAX = 200` in shared): clientKeys of the last 200 phone log rows (desk rows left out), built in `buildLiveState`, so GET live, the POST answer and every 409 `state` carry it. e2e `live-point-guards`: keys listed in order, no `desk:` keys, same list in the 409 state. API `live-point*` + `cache-tags-coverage`: 6 files / 38 tests green.

- **H1 + M1:** `foldView` skips queue items whose key is in `recentKeys` (not folded twice) and the hook prunes them from the stored queue on every state it adopts. A `sentKeys` set (every key that went into a batch, plus everything restored from storage) decides undo: `undoMode(queue, sentKeys)` removes locally only a tap never on the wire, otherwise an UNDO is queued (the server takes the queue in order, so it hits that tap either way). Tests: timeout-then-undo, reload-with-saved-taps, reload-with-unsaved-taps (+ browser case "answer lost, then undo").
- **M2:** sticky `stopped` (stop outcome, 403/404 on any read): taps and undo blocked (`BLOCK_TEXT.stopped` + server message), idle refresh stops. Browser case "unassigned mid-match".
- **M3:** one owner tab per match. `navigator.locks` lock `live-point:<id>` (ifAvailable, other tab retries every 3 s); fallback storage heartbeat (2 s beat, 6 s stale). Second tab shows "Trận này đang mở ở tab khác" (message only, no taps; the queue hook is not mounted there, so it cannot touch the stored queue). Pure logic `live-point-tab-owner.ts` unit-tested.
- **M4 + L1:** budget 6000/min per IP (constant `LIVE_POLL_MAX_PER_WINDOW`), sweep of a full table throttled with `sweepAt`. Note for docs: in-memory per instance, N replicas = N x ceiling.
- **L2:** taps only wait while a retry timer runs; delay = max(back-off, `Retry-After`). **L3:** `isOlder` guard on every adopted state (lastSeq, then version). **L4:** match-detail error gives a retry screen. **L5:** desk indicator stops polling on error. **L6:** `key={id}` on the body. **L7:** 422 `SCORE_INVALID` drops the refused SET and what follows, keeps the taps before it, with its own message. **L8:** full queue (500) blocks taps with a visible message.
- **UI:** U1 back guard takes texts ("Còn điểm chưa gửi" / "Rời trang" / "Ở lại", not red) and the body says the taps are kept. U2 polite `role="status"` always present, speaks only when something is held back. U3 one message at a time in an always-reserved 88 px slot (columns and toolbar do not move). U4 header link min 48 px. U5 pending count = POINT taps only; "Mất mạng" only for network errors, 5xx shows "Máy chủ lỗi, đang thử lại". U6 public score: hidden "3 đến 1" / "3 to 1" (`match.live.scoreTo`) + visible dash aria-hidden.
- Hook split: `live-point-queue-helpers.ts`; all files under 200 lines.
- Not done: client e2e for `router.refresh` on game end (needs a Game row seeded plus the revalidation path; left out, noted). Admin browser spec updated for H1 and M2 (mocked harness: lost answer via `route.abort` after applying, 403 on points and live). Not run.
- Tests: admin node 337, client unit (live-point-score) 12 green; gate below.

Fix round 1 gate: `pnpm turbo run lint typecheck test --filter '...[main]' --continue`: lint/typecheck green, 22/24 test tasks. Two unrelated flaky reds (worker real-Mailpit `public-mail-processor`; API `error-tracking.e2e-spec` collector timing) both green on rerun (worker `--concurrency=1` 4/4; API `error-tracking` + `live-point*` 34/34). Targeted API e2e `live-point*` + `cache-tags-coverage` earlier: 6 files / 38 tests green (incl. the new recentKeys test).
