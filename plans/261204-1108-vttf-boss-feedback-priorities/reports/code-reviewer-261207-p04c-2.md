# Code review: phase 04c-2 (umpire point scoring UI, desk indicator, public live score)

Branch `v4/04c-2`, range `4fca6ea..f728ee2` (0ccb4a7, e1e3c35, 30b6397, f728ee2). 48 files, +1969/-29. No API source changed. Findings only, no code edits.

## Score: 7.5/10

Clean, well-factored pure modules (storage / view / flush plan), the view really folds the queue through the engine's own `applyItem`, SET validation is the server's `isPlayableScore` + GAME_SCORE_UNREACHABLE wording, the 409 `state` path works end to end (API filter forwards `state` in DETAIL_KEYS), conflicts drop once and never resend, GAME events are byte-identical except the new event-form card. The undo of a tap that was already sent but not acknowledged is wrong, and the reload double count the developer noted is real. Both can leave a wrong score on the public page after one bad Wi-Fi moment.

Counts: Critical 0 · High 1 · Medium 4 · Low 8 · UI 6.

## High

### H1. Undo of a tap that was sent but never acknowledged removes it on the phone only, and the point comes back later without a message
`apps/admin/src/pages/umpire/live-point-view.ts:215-218` (`undoMode`), `use-live-point-queue.ts:88-95,129`.
- `undoMode` treats every queued item past `inFlight` as never sent. After a failed batch (`TIMEOUT` after 20 s, or a dropped connection after the server committed), `inFlight` is reset to 0 but the items are still queued, and the server may already hold them.
- Scenario: the umpire taps (a), the POST times out with the transaction already committed, then the umpire presses Hoàn tác. `undoMode([a], 0)` returns `'remove-last'` (checked with a scratch node test), so the queue becomes empty and the phone shows the score without a. No request goes out. 8 s later the idle refresh (queue empty) reads the server, and a appears again with no notice. If the umpire does not notice, the next taps build on a score with one extra point, and the game can end one point early on the desk and the public page.
- Fix: keep a `sentKeys` set (a ref, filled whenever an item goes into a batch; on mount, fill it with every item loaded from storage, because they may have been sent before the reload). Use `'remove-last'` only when the last item's key is not in `sentKeys`. Otherwise enqueue an `UNDO`. That is always right: the server handles the queue in order, so the UNDO targets that tap whether or not the earlier attempt reached it, and `foldView` already handles an UNDO of a queued tap (history pop). Add a node test for `undoMode` with a sent-but-unacknowledged item and a browser case: route returns `abort()` after applying, then undo, then online, then the score is right.

## Medium

### M1. Reload with queued taps: the merge is not idempotent on clientKey (dev concern 3). Double count, then the next real taps are dropped
`use-live-point-queue.ts:136`, `live-point-view.ts:153-189`.
- On mount with a non-empty queue: `flush()` runs first, then `refresh(false)` if there is still no server state. When the flush fails with a retryable error (0, 401, 408, 429, 5xx, CONCURRENT_UPDATE_RETRY) but the GET succeeds, the server state already contains the taps that went through before the reload (their answer was lost), and `foldView` adds them again. Probe: server `1-0 / lastSeq 1` plus queued `a(expectedSeq 0)` shows `2-0`.
- Worse: a new tap during that window gets `expectedSeq = view.lastSeq = 2`. The next flush skips `a` (known key), then the new tap conflicts with the real lastSeq 1, giving `POINT_SEQ_CONFLICT`, and the queue is dropped with "Tỷ số vừa được thay đổi (BĐH hoặc thiết bị khác)…". The umpire loses real taps and is told the desk changed the score.
- `AdminLiveState` carries no clientKeys, so the phone cannot de-duplicate.
- Fix (any one):
  - (a) After a reload, do not fold restored items until one flush has been answered. Show the server state plus "Đang gửi n điểm", and block taps until then.
  - (b) Treat restored items as "maybe applied": if `server.lastSeq > queue[0].expectedSeq`, the head was applied or overtaken, so flush before folding.
  - (c) Contract follow-up: return the clientKeys of the last N log rows (or `appliedKeys` for the batch) in `AdminLiveState`, so `foldView` can skip items the server already holds.

### M2. "Stop" on 403 / 404 does not stop
`live-point-flush-plan.ts:292-293`, `use-live-point-queue.ts:96-103,67-69`.
- 403 `MATCH_NOT_ASSIGNED` (the umpire is reassigned during the match) and 404 come with no `state`, so the hook calls `refresh(false)`. That GET also fails (403), and the catch ignores it because `serverRef.current` exists. The old state with `canEnter: true` stays, so the +1 buttons stay active.
- Every following tap shows an optimistic point, posts, gets 403, and the queue is cleared with the notice again. The idle refresh also gets 403 every 8 s and ignores it.
- Fix: add a `stopped` state set by `outcome.kind === 'stop'` and by 403/404 on `refresh`. Make it part of `tapBlock` (`'closed'`, with the server message), and stop the idle interval. A unit test of the hook outcome can be done through `planAfterError` + a small reducer.

### M3. Two tabs on the same match overwrite each other's queue
`use-live-point-queue.ts:30,48-53`, `live-point-queue-storage.ts:71-78`.
- Each tab keeps its own in-memory queue and writes the whole array to `kamito.admin.umpire.queue.<id>`. Nothing listens to `storage` events.
- Tab A, offline, holds [a1, a2]. The umpire switches to tab B (opened earlier, empty queue) and taps b1. Storage now holds [b1] and a1, a2 live only in tab A's memory. Mobile browsers often discard background tabs, so those taps are lost. When both tabs flush, one of them gets `POINT_SEQ_CONFLICT` and drops its taps, with the "desk changed it" message.
- The server stays consistent (clientKey + expectedSeq), so this is a UX and data-loss issue, not a corruption one.
- Fix: one owner per match, using `navigator.locks.request('kamito-umpire-'+id, {ifAvailable:true})` or a BroadcastChannel claim (fall back to a `storage` event listener). A second tab shows "Trận này đang được bấm điểm ở tab khác" and blocks taps.

### M4. Live poll budget (accepted in principle): its size contradicts its own reason, and it is not shared across instances
`apps/client/src/lib/live-poll-rate-limit.ts:37-57`.
- The decision note says "100 phones polling every 3 s would exhaust the 600/min page bucket". 100 phones × 20 polls/min = 2000/min, which is also over 1200. With a fixed window, the venue IP (and the whole IPv6 /64 via `rateLimitKey`) uses up its 1200 in about 36 s. Every viewer then gets 429 with `Retry-After` until the window resets (about 24 s). The poller honours that, so every spectator at the venue sees a frozen score for about 40 % of each minute once more than 60 phones watch.
- Each request is one Redis read of a 2 s shared entry (`publicGet` → `sharedPublicCache`), so a much higher ceiling is cheap. Suggest 6000/min, or key the budget on IP + matchNo.
- IP source: it uses `clientIp()`, the same trust rule as the page limiter (X-Real-Ip from Traefik, otherwise the last X-Forwarded-For entry), so behind the documented proxy it cannot be forged. Good. If the proxy headers are missing, every visitor shares the bucket `'unknown'` (same as the page limiter, which warns once).
- Multi-instance: the page limiter already has a Redis path (`sharedRateLimitRetryAfter`). The live budget is memory only, so with N replicas the real ceiling is N × 1200 and uneven. That is acceptable as a flood guard. Note it in `docs/public-site.md` or reuse the shared limiter.
- Fail-open: correct (new IPs pass once 20 000 keys are tracked). See L1 for the cost.

## Low

- **L1** `live-poll-rate-limit.ts:46-48`: once the table holds 20 000 keys, every request walks the whole map looking for expired entries (O(n) per request, and there are none to find inside the first minute). An attacker with many IPv6 /64s turns the limiter into CPU load. The page limiter limits its sweep to once per 60 s (`sweepAt`, `public-rate-limit.ts:59-63`). Do the same here.
- **L2** `use-live-point-queue.ts:110-114,92-95`: `enqueue` always calls `flush()`, which clears the backoff timer. During a 5xx or 429 episode, every tap fires a request at once (backoff is skipped), and `Retry-After` on 429 is ignored. Fix: while `failures > 0` and a timer is pending, only append; let the timer send. Use `max(backoffMs, retryAfter*1000)`.
- **L3** `use-live-point-queue.ts:64`: `refresh(false)` (resync without state, `reload()` after confirm, the conflict effect at `umpire-scoring-page.tsx:38-40`) has no stale guard. A GET that answers after a later POST can bring back an older `lastSeq`, and the next tap then carries a stale `expectedSeq`, which causes another conflict and another drop. Apply the `lastSeq <` guard to every refresh, not only background ones.
- **L4** `umpire-scoring-page.tsx:33,47`: if the match-detail query fails (network, or 403 for a reassigned umpire while `/live` still loaded), the page shows `Skeleton` forever with no retry. Handle `detail.isError` like `live.loadError`.
- **L5** `match-live-point-indicator.tsx:30-36`: `refetchInterval` keeps polling every 5 s after errors (403/404; `retry:false` does not stop the interval), and it also polls a POINT+LIVE match nobody is tapping. Stop on error (`refetchInterval: (q) => q.state.status === 'error' ? false : 5000`).
- **L6** `use-live-point-queue.ts:30`, `app.tsx:104`: the queue is initialised once from `matchId`. A same-route navigation `/umpire/matches/A` → `/umpire/matches/B` (no remount) would send A's taps to B, and two fresh matches both have `expectedSeq 0`, so the server would accept them. No in-app link does this today. Add `key={id}` on the page (one line), or reload the queue when `matchId` changes.
- **L7** `live-point-flush-plan.ts:285`: a 400 `SCORE_INVALID` (for example a SET the client thought was playable, or format drift) gets the "changed by the desk or another device" notice and drops the whole queue, including valid taps from the same batch, because the transaction rolls back. Give it a distinct message and keep the taps before the SET (drop only the invalid item).
- **L8** `live-point-queue-storage.ts:81-83`: a full queue (500 items) drops a tap silently, with no notice and no change to the view. Very unlikely, but show a notice.

## UI consistency (checked by reading the CSS and components at 360x640, 390x844, 1440)

- **U1 (medium)** Back guard copy (`umpire-scoring-page.tsx:36` via `use-drawer-back-guard.ts:29-33`): the title "Bỏ tỷ số đang nhập?" and the red "Bỏ và rời đi" button say the taps will be thrown away, while the body says they are kept and sent later. An elderly umpire will press Hủy and stay stuck, or fear data loss. Let the hook take `title` / `okText` (for example "Còn điểm chưa gửi" / "Rời trang", not danger).
- **U2** `umpire-status-line.tsx:179`: `role="status"` is added only when offline. A live region that appears together with its text is often not announced (NVDA, VoiceOver). Keep the role permanently and announce only the offline text (or use `aria-live="polite"` always).
- **U3** `umpire-scoring.module.css:37-42` + `umpire-scoring-page.tsx:113-114`: `.sides` grows to fill the space. When the notice or block Alert (about 40-56 px) appears below the status line, the columns shrink and the toolbar moves up just after a conflict or undo, which is exactly when the umpire reaches for Hoàn tác. Reserve the alert slot (fixed min-height), or put alerts above the columns as an overlay.
- **U4** `umpire-scoring-page.tsx:81`: the header link "← Màn nhập tỷ số" is plain text, about 22 px tall, inside a 48 px row. The checklist says 48 px targets; give it `display:inline-flex; min-height:48px; align-items:center` or a `Button type="link" size="large"`.
- **U5** `live-point-view.ts:226-229`: "Đang gửi {n} điểm" counts UNDO and SET items as points, and "Mất mạng" is shown on 5xx (server down, network fine). Suggest "Máy chủ chưa nhận…" for 5xx.
- **U6** Public block `live-point-score.tsx:92-96`: the dash is `aria-hidden`, so screen readers read "3 1". Add a visually hidden "–" / "to", or an `aria-label` on the region. The block also disappears (layout shift) when the match is decided but still LIVE (`current: null`). That is acceptable but worth noting.
- OK: tokens only (antd `useToken` → CSS vars; public `--color-*` from ui-tokens exist), tabular digits with clamp sizes (2 digits fit a 162 px column at 360), +1 columns ≥ 40dvh (about 378 px available at 360x640 before alerts), toolbar 56 px, modal inputs 48 px with real `<label for>`, one polite region for the score, swap remembered per match, `<Link><Button>` matches the existing dashboard pattern, vi/en keys match (`match.live.*`), the public block sits in the stream-panel rhythm (same 960 px / 16 px margin).

## Focus checklist results

| Area | Result |
|---|---|
| clientKey | `crypto.randomUUID` or a v4 fallback from `getRandomValues`; unique across reloads and tabs (random). appendItem de-duplicates by key. OK |
| Storage corruption / expiry | Malformed or expired entry → removed, empty; blocked storage → memory only; 24 h counted from the last save. OK |
| Batch ≤ 50, order, single in flight | `slice(0, LIVE_POINT_BATCH_MAX)`, `inFlight` guard, loop continues with taps added during the flight. OK (L2 backoff bypass) |
| Flush on online / visible | `online` + `visibilitychange` → `wake()`. OK |
| Never queue a tap `decided()` refuses | `tapBlock` uses the folded view; stale items skipped by `foldView`. OK |
| Conflict → drop once, show server state, no loop | Yes. The 409 `state` is checked by `asLiveState`, otherwise a GET. OK |
| Drift guard → SET required | `needsSet` from `checkGame(current)===null` blocks taps; SET allowed. OK |
| NOTHING_TO_UNDO | resync + "Nhờ BĐH sửa tỷ số". OK |
| 403 / mode-off stop | mode-off / state-invalid OK (state has `canEnter:false`); **403/404 not stopped (M2)** |
| Double count after reload | **M1** |
| Undo offline | Unsent taps are removed locally and a server-held tap is refused offline. That part is correct, but see **H1** for sent-but-unacknowledged taps |
| Engine parity | `applyItem` / `checkGame` / `decided` / `isPlayableScore` from `@kamito/competition-engine`; UNDO semantics (latest live POINT/SET, game reopen) match `undoTarget` + `games.slice`. Only difference: a desk-SET undo target is caught by the server (NOTHING_TO_UNDO), the phone shows `uncertain` until then. OK |
| Admin route / scope | Outside AdminLayout, `RequireAccess matches update`; scope enforced server-side (GET live + `assertMayWrite`). Wake lock is best effort and re-acquired on visible. "Chốt kết quả" only when the view is idle, with `server.version` + `server.games`; a 409 on confirm reloads. OK |
| Desk indicator | POINT+LIVE only, background GET, paused in a hidden tab (React Query default), stops when the drawer closes or status ≠ LIVE (L5 on error) |
| Event form | Own card, default GAME on create, 409 `LIVE_SCORING_MODE_LOCKED` → field error (API only checks it when the mode actually changes). OK |
| Public cache / route | `live` 2 s, `tags: []`, Redis-shared via `publicGet`; params `isUrlPart` + `^\d{1,9}$` → 404; null → 404; throw → 503 + Retry-After 3; `no-store` on every answer. OK |
| Poller | 3 s ±20 %, doubles on failure (cap 5 min), honours Retry-After, pauses when the tab is hidden (pending timer cleared), stops when status ≠ LIVE, own AbortController (5 s). `router.refresh()` only when the number of games or the status changes. No storm: the client state ignores later `initial` props. OK |
| GAME events | No block, no `/api/live` request from the browser (one cached server-side read per LIVE non-tie render). Ties skipped (`!m.tie`, endpoint returns null). CSP `connect-src 'self'` covers it. OK |
| Rules | All files < 200 lines (max `match-drawer-body.tsx` 192, `use-live-point-queue.ts` 176), kebab-case, no code deleted (only single-line edits), GAME-mode drawer/board unchanged. OK |

## Browser specs (read, not run)
- `apps/admin/test/browser/umpire-point-scoring.browser.mjs`: the assertions are sound. `getByText('11–0', {exact:true})` matches because Playwright's strict matcher checks the li's direct text node. The fake server's UNDO target does not skip desk SET rows (the API does), and no case covers that. Missing cases: H1 (lost answer then undo), M1 (reload with an applied queue), M2 (403 mid-match).
- `apps/client/tests/e2e/match-live-point-score.spec.ts`: OK. Inserting points straight into the DB exercises the real API query. Test 2 waits 2.5 s for the shared cache. Not covered: the one `router.refresh` on game end, and the 429 back-off.

## Tests run
- `pnpm turbo run lint typecheck test --filter '...[main]' --continue` with test env `kamito_tt_w1p37b_test` (verified `_test`): see "Gate" below.
- Scratch node probe (deleted afterwards): `undoMode([a],0) === 'remove-last'` for a sent-but-unacknowledged tap (H1), and `foldView` of an applied state plus the same queued tap gives 2-0 with the next `expectedSeq` = 2 (M1).
- Admin node suite: 329/329 (the report says 330; check the count).

## Gate
`pnpm turbo run lint typecheck test --filter '...[main]' --continue` on `kamito_tt_w1p37b_test`: **24/24 tasks green on the first run**, so no flaky reruns were needed. Lint and typecheck are clean. Tests:
- admin 329/329
- client 79 files / 450
- api 279 files / 1710 passed (2 skipped)
- competition-engine 490
- shared 373
- worker 142
- ranking-engine 43

The browser specs were not run (the lead runs them).

## Unresolved questions
1. H1/M1: should the fix be client-only (`sentKeys` + no fold until the first answer), or should 04c-1 add `appliedKeys` / recent clientKeys to `AdminLiveState` (contract change)?
2. M4: raise the live budget (6000/min, or per IP + match), or move it to the shared Redis limiter now?
3. M3: is `navigator.locks` acceptable (Safari 15.4+), or should a BroadcastChannel / `storage` event fallback be used for older iOS?

## Re-review round 1

Range `4efe04f..d7bed99` (fix 902560c, merge a4ff107 of v4/04b, plan notes d7bed99). Findings only, no code edits.

### Verdict: NOT READY, one High left (one-line fix)

### Findings from the first review

| ID | Result |
|---|---|
| H1 | Fixed. `undoMode(queue, sentKeys)`: a tap ever put in a batch (or restored from storage) gets an UNDO row. The server skips the known key and then applies the UNDO at the right seq, so timeout-then-undo is correct whether or not the first POST committed. |
| M1 | Fixed for the fold. `recentKeys` (last 200 phone rows, desk rows left out) is built in `buildLiveState`, so GET live, the POST answer and every 409 `state` carry it (e2e checks GET + 409). `foldView` skips held keys and `adopt` prunes them. The 200-row window cannot age out a still-queued key in practice: at most one batch (50) is ever unacknowledged, and the server dedupe (`known`) covers the whole log. **But see N1: the new mount order brings a new loss path.** |
| M2 | Fixed. `stopped` is sticky (stop outcome, 403/404 on any GET): taps and undo are blocked, the idle refresh stops, and the block text shows once the notice is dismissed. Queued taps left after a GET 403 are dropped by the next POST 403 (expected). |
| M3 | Fixed. Web Locks `ifAvailable`: released on unmount (`release()` resolves the held promise), released by the browser on crash or close. A grant that arrives after unmount returns at once (`!alive`), so there is no orphan lock. The 'other' tab retries every 3 s; the queue hook is not mounted there and reads storage only when it becomes owner. Heartbeat fallback: 2 s beat, stale after 6 s, the owner removes its record on unmount, and garbage reads as free. No deadlock path. |
| M4 / L1 | Fixed. 6000/min, the sweep of a full table runs at most once per window, and the multi-replica note is in the doc comment. |
| L2 | Fixed. Taps only append while `retryPending`; the delay is `max(backoff, Retry-After)`; `wake()` (online/visible) clears it. |
| L3 | Fixed. `isOlder` (lastSeq, then version) guards every adopt except the forced 409 state. lastSeq never goes down (no MatchPoint deletes), so the guard cannot lock the phone out. |
| L4–L6, L8 | Fixed (detail error retry screen, indicator stops on error, `key={id}`, queue-full block). |
| L7 | Fixed for the common case (422 from a SET: keep the taps before it). See N3. |
| U1–U6 | Fixed. See N4 for one a11y side effect of U2. |

Merge a4ff107: both conflicts resolved correctly. `MatchActionBar` keeps `liveScoringMode` + `MatchPointScoringLink`, and 04b's `finishedAt` + `disabled={actions.busy}`. The drawer body passes both and is 192 lines.

### New findings

**N1 (High). A tap made during the first POST after a reload is lost silently**
`use-live-point-queue.ts` mount effect (`void refresh(false); if (queue) void flush();`) and the success branch `setQueue(dropSent(queueRef.current, batch.length))`.
- On mount, the GET and the POST of the restored queue now run in parallel. `refresh(false)` is not a background read, so `adopt` prunes the queue while the batch is still in flight.
- `dropSent` then removes items **by count** from a queue that is already shorter.
- Scenario: before the reload, POST [a] committed but its answer was lost. The umpire taps b, which waits behind the retry timer. Reload. Mount sends GET and POST [a, b]. The GET answers first with `recentKeys` containing a, so the queue becomes [b]. The umpire taps c, so the queue is [b, c]; `flush` returns early because a request is in flight. The POST answers 200, and `dropSent([b, c], 2)` returns []. c is gone: no request, no notice. The phone and the public page are one point short.
- `reload()` from the retry screen can do the same, but there is no view there, so no taps. The mount path is the real one, and it is the exact "reload on bad Wi-Fi" case M1 was about.
- Fix (one line): drop by key, not by count:
  `const sent = new Set(batch.map((i) => i.clientKey)); setQueue(queueRef.current.filter((i) => !sent.has(i.clientKey)));`
  Or make `dropSent(items, batch)` key-based, and add a node test: queue pruned during the flight plus a new tap, then the new tap survives.
- Option to also consider: run the mount GET as background (`refresh(true)`) when the queue is not empty. But the key-based drop is the root fix.

**N2 (Low). Heartbeat fallback under background timer throttling**
Only for browsers without Web Locks (iOS < 15.4). A background tab's 2 s interval can be throttled to about 1/min, so a second tab takes over after 6 s while the first one may still flush once when it wakes up. It flips to 'other' on its next beat. Both use clientKey + expectedSeq, so the server stays consistent, and the worst case is a conflict notice. Accept and document.

**N3 (Low). L7 trim picks the first SET in the batch even when the 422 came from somewhere else**
`scoreInvalid` is also thrown by `validateProgressGames` after a POINT ends a game. In a batch with an earlier valid SET, that SET and everything after it are dropped, and the message names the SET. Rare (it needs format drift). Matching on `issues[0].game === item.gameNo` would be more exact.

**N4 (Low, a11y). The visible status line is now `aria-hidden`**
"Đã lưu" / "Đang gửi n điểm" can no longer be read with the screen-reader cursor; only the warning text reaches the polite region. Drop `aria-hidden` on the `<p>` (the separate live region already keeps the taps quiet), or keep the sr-only span always filled and set `aria-live` only on warnings.

**N5 (Info).** A GET 404 makes `stopped` sticky. A proxy 404 during a deploy would stop the page until reload. Acceptable, because the reload recovers.

### Contract and rules
- `AdminLiveState.recentKeys` is required in shared and present in all three paths (GET, POST answer via `buildLiveState`, and every 409 via `initial`). The 409 body still goes through DETAIL_KEYS `state`. No new route, so route-tag coverage is unchanged (`cache-tags-coverage` green).
- Other consumers of `AdminLiveState`: the admin client only, which treats `recentKeys` as optional (`?? []`), so an older API still works.
- Files under 200 lines (max `match-drawer-body.tsx` 192, `use-live-point-queue.ts` 190, which is close: the N1 fix must not push it over). kebab-case is followed. No AI references in the commit messages.

### Tests run (test DB `kamito_tt_w1p39_test`, `migrate status` up to date)
- Admin `node --test test/live-point-*.test.mjs`: 37/37.
- API `vitest run live-point cache-tags-coverage`: 6 files / 38 tests green (includes the recentKeys e2e).
- Client `tests/unit/live-point-score.test.ts`: 11/11 (the dev report says 12; check the count).
- Admin `tsc --noEmit`: clean.
- Browser specs not run (the lead runs them).

### Remaining before merge
1. N1 (High): key-based drop after a successful batch, plus a node test.
2. N2–N4 optional; N4 is a one-attribute change.
