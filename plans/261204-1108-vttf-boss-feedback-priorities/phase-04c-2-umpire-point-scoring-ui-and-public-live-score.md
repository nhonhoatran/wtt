# Phase 04c-2 — Umpire point-scoring phone UI, desk indicator and public live score (Wave V4, group V4-C)

**Status: merged into main `e7870f5` (2026-12-08); V3/V4 integration gate GREEN (`tester-261207-v34-integration-gate.md`), subsequent V5/V8/V9 regression recorded** · **Schema migration: no**
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-04c-2-umpire-point-scoring-ui-and-public-live-score.md`
Blocked by: 04c-1 (API, contract `packages/shared/src/live-scoring-contract.ts`, engine `live-point-state.ts`), 04a (same public match page), 04b (same i18n files, `match-action-bar.tsx`). Runs alone in V4-C.

## Context Links
- Plan row 4c; 04c-1 phase file (contract copied below). Gap analysis B5.
- Docs: `docs/match-results.md` § Màn hình nhập tỷ số, § Nhập trên điện thoại và xung đột (phone rows, quick entry, conflict panel, back guard), § Trọng tài (W6); `docs/public-site.md` § Tự làm mới (`AutoRefresh`, `MATCHDAY_REVALIDATE_SECONDS`), § Dữ liệu và cache (`publicGet` policies), § Proxy/Rate limit (`/api/*` skips the page limiter), § CSP (`connect-src 'self'`).
- Code (verified): admin `src/app.tsx:102` (print route outside `AdminLayout` = pattern for a full-screen page), `pages/results/{game-score-phone-rows.tsx (177 l.), game-quick-entry.ts, match-conflict-panel.tsx, use-drawer-back-guard.ts, match-action-bar.tsx, match-drawer-body.tsx (187 l.), use-results-event.ts, match-types.ts}`, `pages/event-hub/table-board-card.tsx`, `resources/events/event-form-sections.tsx:126` (pattern `showTicket`), `api/http-client.ts` (`apiFetch`, `background`); client `app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `components/common/auto-refresh.tsx` (`nextDelayMs`, `serverReachable`), `lib/{api-client.ts (publicGet), cache-policy.ts, public-data.ts:65, public-rate-limit.ts (clientIp, rateLimitRetryAfter)}`, `packages/shared/src/public-cache-tags.ts:21` (`match` tag).

## Overview
Priority P1 · Effort ~3 d. Umpire phone page with two big side columns (+1), undo, edit current game, games strip, swap ends, offline queue; desk drawer shows the live game and links to it; event form gets the mode; the public match page shows the live game score by short polling a cached route.

## Key Insights
- Umpires may be elderly and on poor venue Wi-Fi: few, huge targets; every tap is saved locally first (queue with `clientKey`), then flushed in order; the screen never blocks on the network.
- Optimistic score = server state + `applyItem` (same engine reducer as the server) over queued items → no drift between phone and server rules.
- On 409 `POINT_SEQ_CONFLICT` the desk (or another device) changed the game: drop the queue and show the server numbers with the count of dropped taps. Never rebase taps (double-count risk).
- Public: one route handler `/api/live/[slug]/[matchNo]` reading `publicGet(…, policy 'live')` (TTL 2 s, tag `match`) → N viewers cost ≤ 1 API read per 2 s per match. The route sits under `/api`, which the proxy does not rate-limit, so the handler applies the page bucket itself.

## Requirements
- Contract (from 04c-1): `POST /admin/matches/:id/points` `{ items: LivePointItem[1..50] }` → `{data: AdminLiveState}`; `GET /admin/matches/:id/live` → `{data: AdminLiveState}`; `AdminLiveState = { mode, status, version, format:{bestOf,pointsPerGame,winBy}, games:{score1,score2}[], current:{gameNo,score1,score2,lastSeq,gameOver}, lastSeq, decided, canEnter }`; item `{clientKey, expectedSeq, gameNo, action:'POINT'|'UNDO'|'SET', side?, score1?, score2?}`; 409 codes `POINT_SEQ_CONFLICT`/`POINT_GAME_MISMATCH` (with `state`), `LIVE_SCORING_OFF`, `MATCH_ALREADY_DECIDED`, `NOTHING_TO_UNDO`, `LIVE_SCORING_UNSUPPORTED`, `MATCH_STATE_INVALID`; 403 `MATCH_NOT_ASSIGNED`. Public `PublicLiveScore { matchNo, status, mode, games1, games2, games, current|null, seq, updatedAt }`.
- Umpire page `/umpire/matches/:id` (`RequireAccess matches update`, outside `AdminLayout`): header (match no, sub-event, table, games won "2–1"), two columns (name(s), big current points, "+1" button ≥ 40 vh tall), toolbar: "Hoàn tác" (UNDO), "Sửa tỷ số ván" (modal → SET), "Đổi bên" (local only, remembered per match), games strip "11–7 · 9–11". Status line: "Đã lưu" / "Đang gửi {n} điểm" / "Mất mạng: đã giữ {n} điểm trên máy". When `decided`: banner "Trận đã đủ ván thắng" + "Chốt kết quả" (confirm dialog → existing `POST /admin/matches/:id/confirm` `{expectedVersion: version, resultType:'NORMAL', games}`) and link "Mở màn nhập tỷ số" (`/results`) for retirements.
- Desk: results drawer (mode POINT, LIVE) shows "Trọng tài đang bấm điểm · Ván {n}: {a}–{b}" (poll GET live every 5 s while open, `background: true`) and button "Bấm điểm" (when `canEnter`) → umpire page. Desk save keeps working (override).
- Board card: "Bấm điểm" link on LIVE/next match when the event mode is POINT and the viewer may enter.
- Event form: `Form.Item name="liveScoringMode" label="Cập nhật tỷ số trực tiếp"` `Select` options "Theo ván (BĐH/trọng tài nhập tỷ số ván)" = GAME, "Bấm từng điểm (trọng tài dùng điện thoại)" = POINT; help "Bấm từng điểm: trọng tài bấm +1 cho mỗi pha bóng; BĐH vẫn sửa được tỷ số bất cứ lúc nào."
- Public match page (LIVE + mode POINT): block "Ván {n}" with big `a – b` above the score table, updated every 3 s ± 20 % while visible; stops when status ≠ LIVE; existing `AutoRefresh` unchanged.

## Architecture
```
UmpireScoringPage ─ useLivePointQueue(matchId)
   state (GET live) + queue (localStorage 'kamito.admin.umpire.queue.<matchId>') ─▶ view = queue.reduce(applyItem, state)
   tap ─▶ enqueue {clientKey: crypto.randomUUID(), expectedSeq: view.lastSeq, gameNo: view.gameNo, …} ─▶ flush()
   flush: one request in flight, items ≤ 50; ok → state = resp, drop sent; network error → backoff 1,2,4…15 s, 'online' → now;
          409 seq/game → state = error.state, clear queue, alert(dropped n); 403/state invalid → stop + message
Public page (server) ─ getLiveScore(slug,n) once ─▶ <LivePointScore initial=…> (client)
   poll fetch('/api/live/<slug>/<n>') ─▶ route.ts: rateLimitRetryAfter(clientIp) → 429 | publicGet(policy 'live') → JSON no-store
```

## Related Code Files
- **Create:** admin `src/pages/umpire/{umpire-scoring-page.tsx, umpire-side-column.tsx, umpire-score-toolbar.tsx, umpire-edit-game-modal.tsx, umpire-games-strip.tsx, umpire-status-line.tsx, use-live-point-queue.ts, live-point-queue-storage.ts, umpire-scoring.module.css}`; `apps/admin/src/pages/results/match-live-point-indicator.tsx`; `apps/admin/test/live-point-queue-storage.test.mjs`; `apps/admin/test/browser/umpire-point-scoring.browser.mjs`; client `src/app/api/live/[slug]/[matchNo]/route.ts`, `src/components/matches/{live-point-score.tsx, live-point-score.module.css}`; `apps/client/tests/unit/live-point-score.test.ts`; `apps/client/tests/e2e/match-live-point-score.spec.ts`
- **Modify:** admin `src/app.tsx` (route), `pages/results/{match-drawer-body.tsx (indicator slot; extract if >200 l.), match-action-bar.tsx ("Bấm điểm"), match-types.ts}`, `pages/event-hub/table-board-card.tsx`, `resources/events/{event-form-sections.tsx, event-form-values.ts, event-create.tsx (default GAME), event-labels.ts}`, `resources/audit-logs/audit-log-labels.ts` (`match.point.set` "Sửa tỷ số ván khi bấm điểm"); client `app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`, `lib/{cache-policy.ts ('live'), public-data.ts (getLiveScore)}`, `i18n/{vi,en}.json`
- **Delete:** none · **Must not touch:** API/engine/contract (04c-1; report contract gaps instead), `game-score-phone-rows.tsx` and quick entry (GAME flow stays), stream panel (04a), forecast files (04b).

## Implementation Steps
1. **ui-consistency:finding-patterns** on results drawer, phone rows, conflict panel, board card, event form, public match page; record button sizes/tokens to reuse (`ui-tokens`).
2. `live-point-queue-storage.ts` (pure, no imports, node-testable like `match-draft-storage.ts`): `loadQueue`, `saveQueue`, `appendItem`, `dropSent(n)`, corrupt → empty, 24 h expiry.
3. `use-live-point-queue.ts`: state, view (`applyItem` from `@kamito/competition-engine`), `tap(side)`, `undo()` (if the last queued item is a POINT not yet sent → remove locally; else send UNDO), `setGame(a,b)`, flush loop per Architecture; `visibilitychange` → refetch GET live; Screen Wake Lock when supported (ignore errors).
4. Page + components; back navigation guarded by `use-drawer-back-guard.ts` semantics when queue non-empty ("Còn {n} điểm chưa gửi. Rời trang?").
5. Desk indicator + "Bấm điểm" in action bar; board card link; event form field.
6. Client: cache policy `'live'` → `LIVE_SCORE_TTL_SECONDS = 2`; `getLiveScore` (tags `[tags.match(slug,n)]`); route handler (validate `isUrlPart(slug)`, `/^\d{1,9}$/`; 429 with `Retry-After`; `null` → 404); `live-point-score.tsx` (poll with `nextDelayMs(3, failures)`, pause when hidden, stop when status ≠ LIVE, `aria-live="polite"` on the score); page renders it for LIVE matches only when `getLiveScore` returns `mode === 'POINT'`. Copy keys `match.live.{gameLabel, updating, umpireScoring}` vi/en.
7. **ui-consistency:verifying** at 360×640 and 390×844 (one-hand reach, 48 px min targets, contrast in sunlight theme), 1440 desk drawer, public page 390/1440.

## Todo List
- [x] finding-patterns (checklist written by hand) · [x] F tests red · [x] queue storage · [x] queue hook · [x] umpire page · [x] desk indicator + links · [x] event field · [x] public route + poller · [x] code review and fix round 1 (`902560c`: `recentKeys`, sent-key undo, stop state, tab owner, poll budget 6000/min) · [x] N1 key-based drop (`f819d63`) · [x] re-review of the N1 fix (READY, `code-reviewer-261207-p04c-2-n1-fix.md`) · [ ] verifying (browser, lead: ui-consistency:verifying at 360x640, 390x844, 1440; browser suite passed, complete separate visual checklist not signed off) · [x] integration gate on v34/int (GREEN, report `tester-261207-v34-integration-gate.md`)

Report: [fullstack-developer-261207-p04c-2.md](reports/fullstack-developer-261207-p04c-2.md) · [code-reviewer-261207-p04c-2.md](reports/code-reviewer-261207-p04c-2.md)

## Success Criteria (F = must fail on HEAD)
- **F** `live-point-queue-storage.test.mjs`: append/drop/expiry/corrupt.
- **F** browser `umpire-point-scoring.browser.mjs` (real API on `_test`): 11 taps → game row saved; offline (route abort) 3 taps → "đã giữ 3 điểm" → back online → flushed once (server seq +3); desk save in between → conflict alert, server score shown; undo; decided → confirm → OFFICIAL.
- **F** client unit `live-point-score.test.ts` (render + stop rule) and e2e `match-live-point-score.spec.ts` (LIVE POINT match shows current game; GAME match renders no block and makes no `/api/live` request).
- Regression: admin `game-quick-entry.test.mjs`, `match-draft-storage.test.mjs`, phone score entry browser test, client match page e2e, CSP enforce test.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin test
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test
node apps/admin/test/browser/umpire-point-scoring.browser.mjs
pnpm --filter @kamito/client exec playwright test tests/e2e/match-live-point-score.spec.ts
```

## Switch
| Key | Default | Read where | Effect |
|---|---|---|---|
| `Event.liveScoringMode` | `GAME` | admin: action bar, board card, drawer indicator (via event); client: page renders poller only when live endpoint says `POINT` | GAME: no new button, no polling, pages identical to today |

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Mis-taps by elderly umpires | H×M | big targets, undo always visible, edit-game modal, desk override; GAME mode fallback per event |
| Phone sleeps / browser kills tab | M×M | queue in localStorage; wake lock; refetch on visibility |
| Poll load on match day | M×L | 2 s shared cache, 3 s ± 20 % client period, pause when hidden, 429 back-off |
| Double count after conflict | L×H | queue dropped on conflict, never rebased |

## Security Considerations
- Umpire page uses the same session/permissions; API enforces scope. Queue holds only scores (no PII). Public route validates params, rate-limited, returns only public scores, `no-store` to the browser (shared cache stays server-side).

## Next Steps
- V4 gate: full V4 e2e + three rollback rehearsals; field test with BTC on 2 tables. Follow-ups: live points on the TV board, team rubbers in POINT mode, server/serve indicator.

## Unresolved questions
- Q1 Poll period 3 s ok? Alternative 5 s (less load) or 2 s (snappier).
- Q2 Show live points on the TV board in v1? (recommend later; board refresh is page-level).

## Lead decisions (Session 2 — override defaults above where they differ)
- Public polling 3 s. TV board does not show live points in v1.
See [decisions](decisions.md).

## PM sync — 2026-12-09

N1 re-review and the integration gate are closed by the linked reports. Browser suites ran on V3/V4 and later V5/V8; the separate full visual checklist at every named viewport has no complete hand-back, so its checkbox stays open.
