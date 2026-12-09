# Phase 07 — Tail fixes: red API test, umpire finish lock, 04c-2 Lows, retention purge switch

**Status: merged into main `1ae447c`; review/fixes and V5 gate GREEN, umpire/scoring browser 76/76 before full gate; defaults later superseded by phase 08** · **Schema migration: none** (reserved if ever needed: `20261208130200`) · **Risk: medium (07.4 touches personal data; ships switched off)**
Cook: `/ck:cook --auto f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-07-tail-fixes-umpire-lock-live-lows-and-retention-purge.md`
Branch: `v5/tail-fixes` from `main`. Runs beside V5a (draw pages), V5c (client PWA shell), club ranking (ranking-engine/API/public). Sub-items 07.1–07.4 own disjoint files; one developer can run them in order, or 07.1 / 07.2+07.3 / 07.4 as three lanes (07.2 and 07.3 share `use-live-point-queue.ts`, `live-point-flush-plan.ts` → same lane).

## Context Links
- Reports: `reports/code-reviewer-261207-p03a.md:177`, `reports/fullstack-developer-261207-p03a.md:68`, `reports/fullstack-developer-261207-p03b.md:85`, `reports/code-reviewer-261207-p03c.md:69` (session-lifecycle red, DB-dependent); `reports/code-reviewer-261208-umpire-finish-button.md` (M1, L1, L2); `reports/code-reviewer-261207-p04c-2.md` § Re-review round 1 (N2, N3, N5) and `reports/code-reviewer-261207-p04c-2-n1-fix.md` § Remaining prefix assumption; `reports/code-reviewer-261207-p04a.md`, `reports/code-reviewer-261207-p04c-1.md` (Lows, re-checked below).
- Phase 39: `plans/261130-0948-match-day-hardening-and-feature-program/phase-39-storage-privacy-and-data-lifecycle.md` (gate 3 + 4, "Deferred" note).
- Docs: `docs/match-results.md` § Kết thúc trận (V4, 04b) (line ~401), live-point error table (line ~457); `docs/huong-dan-trong-tai-bam-diem.md` § Kết thúc trận khi đã đấu xong (line ~138); `docs/deployment-env-reference.md` (runbook home, next to "Chuyển file import sang bucket riêng").
- Prior art: `apps/worker/src/public-mail/registration-payment-expiry.ts` (compare-and-set UPDATE + SYSTEM audit), `apps/worker/src/processors/payment-receipt-retention.ts` (event end + N days).

## Overview
Priority P2 · Effort ~8.5 h (07.1 0.5 h, 07.2 3 h, 07.3 1.5 h, 07.4 3.5 h, 07.5 0 h).
Bundle of small leftovers so `main` is green and the umpire flow is safe before match day:
1. 07.1 Make `session-lifecycle` "never leaves zero active admins…" independent of how many admins the shared test DB holds.
2. 07.2 A match marked "Kết thúc trận" refuses new points (POINT/SET) with 409 `MATCH_FINISHED` until "Hủy kết thúc"; phone shows why, finish bar label follows server state (fixes L1).
3. 07.3 04c-2 Lows: N2 (heartbeat fallback wake-up), N3 (+ prefix note: trim the refused SET only), N5 (proxy 404 no longer stops the page).
4. 07.4 Retention purge of never-decided PENDING registrations / NEW_PROFILE claims, behind a setting default `off`, with `dry-run` mode first.
5. 07.5 04a / 04c-1 accepted Lows: verified all closed on `main` → nothing to do (one optional doc line).

## Key Insights (root causes, verified on `main` db43521)

### 07.1 session-lifecycle red = test defect, not code
- `apps/api/test/session-lifecycle.e2e-spec.ts:102` asserts `prisma.user.count({ role:'ADMIN', isActive:true }) === 2` — a **global** count. Production guard `apps/api/src/modules/users/user-update-rules.ts:50` also counts globally (correct: "never zero admins in the system").
- The shared `_test` DB keeps other active ADMIN rows: seed/fixture admins (`public-account-registration-*.e2e-spec.ts` even rely on one existing via `findFirstOrThrow({ role:'ADMIN' })`), Playwright `full-ui-setup.seed.ts`, kits whose `close()` `deleteMany` was skipped after a crash. Reports: "expected 2, got 4" on one DB, green on fresh DBs (p03c, p04b). `fileParallelism: false` (`apps/api/vitest.config.ts:17`) → not a parallel race between files.
- With N > 2 admins the race is not a race: both demotes may legally succeed, so `survivors >= 1` would also fail. The test must create the precondition (exactly two active admins) itself, not assert it.
- Fix: inside the test, deactivate every *other* active admin (record ids), run the race, restore them in `finally`. Same DB-guard (`_test`) as today. No production change.

### 07.2 Taps after "Kết thúc trận" (M1) + stale label (L1)
- `live-point.service.ts` `apply()` never looks at `Match.finishedAt`; `match-play-end.ts:9-13` keeps an existing stamp, so a manually finished 1-1 match keeps taking points while forecast/public show the table free (`schedule-forecast.ts:44`), and the real deciding point never restamps.
- `AdminLiveState` (`packages/shared/src/live-scoring-contract.ts:51`) has no `finishedAt`; the bar reads it from the detail query (`umpire-scoring-page.tsx:50`), refetched only by its own mutation → stale after desk finish / undo (L1).
- Lock order already serializes the two writes: `MatchFinishService` and `apply()` both lock the match row (`loadMatchLocked`), so "finish then tap" is deterministic.
- `canEnter` must stay true while finished, else the finish bar (needs `server.canEnter`) and "Hủy kết thúc" disappear. Lock is a separate signal.
- UNDO stays allowed (same as a decided match): a mistaken last tap can still be taken back; it cannot advance the score.
- In a batch, `applyProgressGames` may clear/stamp `finishedAt` (deciding point, undo of it). The response is built from the in-memory `m` → would return a stale `finishedAt` and block the phone until next poll. `applyProgressGames` must return the change so `m` is updated.
- L2 (bar enabled when stopped) is already fixed in `be9b06a` (`live.block !== 'stopped'` at `umpire-scoring-page.tsx:131`).

### 07.3 04c-2 Lows
- N2: `use-umpire-tab-owner.ts` heartbeat (only browsers without Web Locks, iOS < 15.4) beats on a 2 s interval only; a woken background tab may flush before its next beat. Server stays consistent (clientKey + expectedSeq) → cheap mitigation: beat immediately on `visibilitychange` (visible) and on a `storage` event for the same key.
- N3: `planAfterError` (`live-point-flush-plan.ts:63`) trims at the *first* SET in `queue.slice(0, batch)` for any 422/400. `scoreInvalid` is also raised by `validateProgressGames` after a POINT ends a game, and the queue can be pruned during flight (re-review "prefix assumption"), so the slice may not be the batch. Fix: pass the batch keys; only a SET whose `clientKey` is in the batch and whose `gameNo` equals `issues[0].game` (when present) is trimmed; otherwise resync as today.
- N5: `isStopStatus(404)` → a proxy/deploy 404 (`code === 'HTTP_404'`, built in `http-client.ts:140`) makes `stopped` sticky. Only an app 404 `MATCH_NOT_FOUND` (`match-result-errors.ts:4`) should stop; other 404s are transient (retry/back-off).

### 07.4 Retention purge (phase 39 gate 3)
- DB CHECKs force the shape: `Registration_partner_shape_check` → gender/birth date may be NULL only when `status <> 'PENDING'`; `PlayerClaim_new_profile_state_check` → NEW_PROFILE with NULL gender/birth date must be REJECTED (or decided with a player). So "erase" = "close the row" in one UPDATE: registration → `CANCELLED`, claim → `REJECTED`.
- `cancelReason` enum has only `REGISTRANT | PAYMENT_EXPIRED`; NULL is allowed (CHECK `Registration_cancel_reason_check`) and renders as plain "Đã hủy" in admin (`online-registration-labels.ts:113`) and client. Using NULL avoids a migration.
- Mail: redrive (`account-notice-redrive.ts:32-41`) re-sends REJECTED claims with `notifiedAt IS NULL` and `reviewedAt` in the last 7 days → set `notifiedAt = now` so the purge is silent (event long over, nothing to act on).
- Owner never chose a duration/origin (phase 39 note) → job ships with mode `off`; `dry-run` reports counts/ids only; `apply` is a deliberate admin switch after the dry-run is reviewed.
- Rows with money trail (`paidAt` or `receiptUploadedAt` set) are never touched (BTC must refund/decide); receipts stay with the existing receipt retention (gate 4: separate).

### 07.5 04a / 04c-1 Lows — re-checked, all closed
- 04a: L-r1 fixed (`match-stream-url.ts:26` decodes), L-r2 fixed (`session-table-schedule.module.css:29`), L4 fixed (`match-stream-field.tsx` `setUrl(result…)`), L5 fixed (`scheduleKey` in `invalidate`), L1 (`match-stream-tags.ts`) fixed, L6 (`cache-tags.ts` 179 l.).
- 04c-1: L1 fixed (`state()` RepeatableRead), L2 fixed (`live-score.query.ts:38`), L3 fixed (all 409s carry `initial`), L7 fixed (`isPlayableScore`), L6 fixed (spec 145 l.), M2 fixed (CHECK `side IS NOT NULL`). L5 (phone cannot undo the deciding tap after a reopen) is design; optional one line in `docs/match-results.md`.

## Requirements
Functional
- F1 (07.1) Test passes on any `_test` DB regardless of extra active admins; leaves DB as found.
- F2 (07.2) `POST /admin/matches/:id/points`: a POINT or SET while `finishedAt != null` and match not decided → 409 `MATCH_FINISHED` with `state`; whole batch rolled back (all-or-nothing, as today). UNDO accepted. Desk save-progress, confirm, finish/unfinish: unchanged.
- F3 (07.2) `AdminLiveState.finishedAt?: string | null` in GET, POST answer and every 409 `state`.
- F4 (07.2) Phone: when `server.finishedAt && !view.decided` → +1 columns and "Sửa tỷ số ván" disabled, alert slot shows `BLOCK_TEXT.finished`; "Hoàn tác" still works; finish bar label from `server.finishedAt` (falls back to detail for old API); after own finish/unfinish the live state reloads.
- F5 (07.2) A queued batch refused with `MATCH_FINISHED` → resync (queue dropped) with a specific notice.
- F6 (07.3) N2/N3/N5 behaviour as in Key Insights.
- F7 (07.4) Settings `dataRetention.pendingPurge.mode` (`off` | `dry-run` | `apply`, default `off`) and `dataRetention.pendingPurge.days` (30–3650, default 365). Worker job every 6 h: off → no query beyond the setting read; dry-run → counts + first 50 ids logged and returned, zero writes; apply → closes eligible rows in bounded batches with SYSTEM audit.
- Eligible registration: `status PENDING`, `paidAt NULL`, `receiptUploadedAt NULL`, event `endDate < today − days`. Eligible claim: `kind NEW_PROFILE`, `status PENDING`, `createdAt < now − days`.

Non-functional
- No migration. All files < 200 lines (`use-live-point-queue.ts` is 190 → net ≤ +5 lines there; move helpers to `live-point-queue-helpers.ts` if needed). Default behaviour of everything except the M1 bug fix is unchanged.
- Logs: ids and counts only; audits never hold gender/birth date/answers.

## Architecture

### 07.2 data flow
```
phone tap ─► queue ─► POST /points ─► apply(): lock match
                                     ├ known clientKey → skip
                                     ├ !openForPoints → 409 MATCH_STATE_INVALID
                                     ├ action≠UNDO & decided → 409 MATCH_ALREADY_DECIDED   (unchanged order)
                                     ├ action≠UNDO & m.finishedAt → 409 MATCH_FINISHED {state}   (NEW)
                                     └ applyItem … applyProgressGames → returns {finishedAt?} → m updated
                                   ◄─ {data: AdminLiveState + finishedAt}
phone: tapBlock(state, view): stopped > closed > decided > finished(NEW) > needs-set > uncertain > queue-full
finish bar: finished = server.finishedAt !== undefined ? Boolean(server.finishedAt) : Boolean(match.finishedAt)
            onDone → live.reload()   (also 8 s idle poll keeps it fresh → L1)
```

### 07.4 data flow
```
public-mail worker scheduler (every 6 h) ─► PENDING_RETENTION_JOB ─► purgeStalePending(prisma, logger, now)
  readSettings([mode, days]) ── off → {mode:'off'} return
  candidates = findMany(eligible, take 200, select id)            (registrations, then claims)
  dry-run → log {mode, registrations:n, claims:m, sampleIds≤50} → return, no write
  apply   → $transaction: updateManyAndReturn(where = eligible ∧ id ∈ candidates)   ← predicate repeated (compare-and-set)
              registration: status CANCELLED, cancelReason NULL, cancelledAt now, notifiedAt now, partnerGender NULL, partnerBirthDate NULL
              claim:        status REJECTED, reviewedAt now, notifiedAt now, decisionNote fixed text, proposedGender NULL, proposedBirthDate NULL
            auditLog.createMany SYSTEM: 'registration.retentionClose' / 'playerClaim.retentionClose', before {status:'PENDING'}, after {status}
```

## Related Code Files

Modify
- 07.1: `apps/api/test/session-lifecycle.e2e-spec.ts`
- 07.2 API/shared: `packages/shared/src/live-scoring-contract.ts` (optional `finishedAt`), `apps/api/src/modules/live-scoring/live-point-errors.ts` (`matchFinished`), `apps/api/src/modules/live-scoring/live-point.service.ts` (guard + use returned change), `apps/api/src/modules/live-scoring/live-point-view.ts` (`finishedAt` in `buildLiveState`), `apps/api/src/modules/match-results/match-progress-apply.ts` (`applyProgressGames` returns `{ finishedAt?: Date | null }`, callers that ignore it unchanged)
- 07.2 admin: `apps/admin/src/pages/umpire/live-point-view.ts` (`TapBlock` + `'finished'`, `tapBlock`, `BLOCK_TEXT.finished`), `apps/admin/src/pages/umpire/live-point-flush-plan.ts` (`resyncNotice` branch), `apps/admin/src/pages/umpire/umpire-scoring-page.tsx` (finished source, `canEdit`, `onDone`), `apps/admin/src/pages/umpire/umpire-finish-bar.tsx` (`onDone?` prop), `apps/admin/test/browser/umpire-point-support.mjs` (fake: `finishedAt` in state, 409 on POINT/SET when finished)
- 07.3: `apps/admin/src/pages/umpire/use-umpire-tab-owner.ts` (N2), `apps/admin/src/pages/umpire/live-point-flush-plan.ts` (N3 signature, N5 `isStopStatus(status, code)` + transient 404), `apps/admin/src/pages/umpire/live-point-queue-helpers.ts` (`failedCall` carries `issueGame`), `apps/admin/src/pages/umpire/use-live-point-queue.ts` (2 call sites)
- 07.4: `packages/shared/src/app-setting-registry.ts` (+1 import, +1 spread) **shared file**, `packages/shared/src/index.ts` (+1 export) **shared file**, `apps/worker/src/public-mail-worker.ts` (scheduler + dispatch)
- Docs: `docs/match-results.md` (MATCH_FINISHED row, finish section, `finishedAt` in state, optional 04c-1 L5 line), `docs/huong-dan-trong-tai-bam-diem.md` (boss-facing: plain Vietnamese, no AI/dev jargon), `docs/deployment-env-reference.md` (retention switch runbook), `plans/261130-0948-match-day-hardening-and-feature-program/phase-39-storage-privacy-and-data-lifecycle.md` (status note), `docs/project-changelog.md` **shared file (append only)**

Create
- `apps/admin/test/browser/umpire-finish-lock.browser.mjs` (new case file; `umpire-point-scoring.browser.mjs` is 186 l.)
- `packages/shared/src/data-retention-settings.ts` (+ `data-retention-settings.test.ts`)
- `apps/worker/src/public-mail/pending-registration-retention.ts` (+ `pending-registration-retention.test.ts`, real Postgres, reuse `registration-payment-expiry.fixtures.ts`)

Delete: none.

Tests to extend: `apps/api/test/live-point-guards.e2e-spec.ts` (or new `live-point-finished-lock.e2e-spec.ts` if > 200 l.), `apps/admin/test/live-point-view.test.mjs`, `apps/admin/test/live-point-flush-plan.test.mjs`, `apps/admin/test/live-point-tab-owner.test.mjs` (only if a pure helper is added).

## Implementation Steps

### 07.1 session-lifecycle (test only)
1. In the "never leaves zero active admins…" test, after `createUser({ role:'ADMIN' })` for `other`: `const bystanders = await kit.prisma.user.findMany({ where: { role:'ADMIN', isActive:true, id: { notIn: [admin.id, other.id] } }, select: { id:true } });` then `updateMany({ where:{ id:{ in: ids } }, data:{ isActive:false } })`.
2. Keep `expect(count).toBe(2)` (now a true precondition check).
3. In `finally`: restore bystanders `isActive:true` **first**, then the existing `admin` role restore + re-sign-in. Comment why (shared DB may hold fixture admins).
4. Note: deactivating does not revoke their sessions in other files (runs are serial, `fileParallelism:false`).

### 07.2 Finish lock (API)
1. `live-point-errors.ts`: `export const matchFinished = (state: AdminLiveState) => withState('MATCH_FINISHED', 'Trận đã được báo kết thúc. Bấm "Hủy kết thúc" nếu trận còn đấu tiếp', state);`
2. `live-point.service.ts` loop, right after the `matchAlreadyDecided` check (inside `if (item.action !== 'UNDO')`): `if (m.finishedAt) throw matchFinished(initial);`. Decided first keeps today's code for decided matches.
3. `match-progress-apply.ts`: `applyProgressGames` returns `finished` (already computed at line 28). Signature `Promise<{ finishedAt?: Date | null }>`; existing callers compile unchanged.
4. `live-point.service.ts`: `const change = await applyProgressGames(...); m = { ...m, ...change, version: m.version + 1 };` so the answer carries the fresh stamp.
5. `live-point-view.ts` `buildLiveState`: add `finishedAt: m.finishedAt?.toISOString() ?? null`.
6. `live-scoring-contract.ts`: `/** Set by "Kết thúc trận" or the deciding game; while set on an undecided match, POINT/SET get 409 MATCH_FINISHED. Optional for older APIs. */ finishedAt?: string | null;`
7. Check `apps/api/src/common/filters/http-exception.filter.ts` passes `state` for the new code (it is keyed by field, not code — confirm, no change expected).

### 07.2 Finish lock (admin phone)
1. `live-point-view.ts`: `TapBlock` += `'finished'`; in `tapBlock` after `if (view.decided) return 'decided';` add `if (state.finishedAt) return 'finished';`; `BLOCK_TEXT.finished = 'Trận đã được báo kết thúc. Bấm "Hủy kết thúc" nếu còn đấu tiếp.'`.
2. `live-point-flush-plan.ts` `resyncNotice`: `if (code === 'MATCH_FINISHED') return \`Trận đã được báo kết thúc, không ghi thêm điểm.${lost}\`;` (not a STOP code → no sticky stop).
3. `umpire-alert-slot.tsx`: no change (`block !== 'decided'` already shows other blocks; `finished` uses `type="warning"` via the existing branch).
4. `umpire-scoring-page.tsx`: `canEdit={open && view.current !== null && live.block !== 'finished'}`; pass `finishedAt={server.finishedAt !== undefined ? server.finishedAt : match.finishedAt}` and `onDone={() => void live.reload()}` to `UmpireFinishBar`. Keep line count ≤ 145.
5. `umpire-finish-bar.tsx`: props `match: { id; eventId }`, `finishedAt?: string | null`, `onDone?: () => void`; `run().then(onDone)` on both buttons. Copy unchanged.
6. Browser fake + new spec `umpire-finish-lock.browser.mjs` (360 and 390): finish → +1 disabled, warning text visible, Hoàn tác enabled; Hủy kết thúc → +1 enabled; desk-side finish (set `s.finishedAt` in fake) → after idle poll the bar reads "Hủy kết thúc" (L1); no horizontal overflow; +1 columns do not move when the warning appears (alert slot is reserved).

### 07.3 04c-2 Lows
1. N2 `use-umpire-tab-owner.ts` `useHeartbeatOwner`: `const onWake = () => { if (!document.hidden) beat(); }; const onStorage = (e: StorageEvent) => { if (e.key === key) beat(); };` add/remove listeners on `document` `visibilitychange` and `window` `storage` beside the interval. Comment: server is still safe via clientKey/expectedSeq; this narrows the two-owner window.
2. N3 `live-point-flush-plan.ts`: `FailedCall.issueGame?: number`; `planAfterError(error, queue, batchKeys: ReadonlySet<string>)`: `const bad = queue.findIndex((i) => batchKeys.has(i.clientKey) && i.action === 'SET' && (error.issueGame === undefined || i.gameNo === error.issueGame));`. `live-point-queue-helpers.ts` `failedCall`: `issueGame` from `(error.issues?.[0] as { game?: unknown } | undefined)?.game` when a number. `use-live-point-queue.ts:93`: pass `new Set(batch.map((i) => i.clientKey))`.
3. N5 `live-point-flush-plan.ts`: `isStopStatus(statusCode, code?)` → `statusCode === 403 || (statusCode === 404 && code === 'MATCH_NOT_FOUND')`; `isTransient` adds `statusCode === 404 && code !== 'MATCH_NOT_FOUND'`. `use-live-point-queue.ts` refresh catch passes `error.code`. Update `live-point-flush-plan.test.mjs:44-45` expectations (`isStopStatus(404)` → false, `(404,'MATCH_NOT_FOUND')` → true, `(404,'HTTP_404')` → false; planAfterError 404 HTTP_404 → retry).
4. Tests: flush-plan cases for N3 (POINT-caused 422 with earlier valid SET → resync, not trim; pruned queue + appended SET → not trimmed; matching SET with `issueGame` → trim) and N5. Heartbeat change has no pure helper → covered by reading + existing browser two-tab spec; do not add a hook test harness (YAGNI).

### 07.4 Retention purge (off by default)
1. `packages/shared/src/data-retention-settings.ts` (group `publicAccounts` to avoid touching `APP_SETTING_GROUPS`):
   - `pendingPurgeMode`: `defineAppSetting({ key:'dataRetention.pendingPurge.mode', schema: z.enum(['off','dry-run','apply']), defaultValue:'off', editor:{ kind:'choice', options:[{value:'off',label:'Tắt'},{value:'dry-run',label:'Chạy thử (chỉ đếm, không sửa)'},{value:'apply',label:'Bật (đóng hồ sơ quá hạn)'}] }, label:'Tự đóng đăng ký và hồ sơ chờ quá hạn', description:'Đăng ký chưa duyệt của giải đã kết thúc và hồ sơ VĐV mới chưa duyệt quá số ngày bên dưới sẽ được đóng, xóa ngày sinh và giới tính. Không gửi email. Không đụng hồ sơ đã đóng tiền hoặc đã gửi biên lai. Chạy thử trước khi bật.' })`
   - `pendingPurgeDays`: `defineNumberSetting({ key:'dataRetention.pendingPurge.days', min:30, max:3650, defaultValue:365, unit:'ngày', label:'Số ngày giữ hồ sơ chờ', description:'Đăng ký: tính từ ngày kết thúc giải. Hồ sơ VĐV mới: tính từ ngày gửi.' })`
   - `export const PENDING_RETENTION_JOB = 'pending-registration-retention';`
   - Test: defaults (`off`, 365), schema rejects `'on'`, days bounds.
2. Register: `app-setting-registry.ts` `...dataRetentionSettings`; `index.ts` `export * from './data-retention-settings.js';`.
3. `apps/worker/src/public-mail/pending-registration-retention.ts` (~130 l.): `purgeStalePending(prisma, logger, now = new Date())` → `{ mode, registrations: { eligible, closed }, claims: { eligible, closed }, sampleIds }`. Steps per Architecture. Batch 200 each. Cutoffs: registrations `endDate < startOfUtcDay(now) − days`; claims `createdAt < now − days`. Transaction per entity type; UPDATE repeats full predicate + `id in candidates`. Log one `info` summary (ids only in dry-run sample, max 50).
4. `public-mail-worker.ts`: `upsertJobScheduler('pending-registration-retention-6h', { every: 21_600_000 }, { name: PENDING_RETENTION_JOB, data:{}, opts:{ removeOnComplete:{count:20}, removeOnFail:{count:100} } })`; dispatch `if (job.name === PENDING_RETENTION_JOB) return purgeStalePending(prisma, logger);`. Stays ≤ 100 lines.
5. Worker test (real Postgres, fixture from `registration-payment-expiry.fixtures.ts`): mode off → zero writes, zero queries on registrations (spy not needed: assert rows unchanged); dry-run → counts right, zero writes; apply → eligible PENDING (ended event, no money) closed + gender/birth NULL + audit SYSTEM + `notifiedAt` set; untouched: paid, receipt-uploaded, event not past cutoff, APPROVED/REJECTED, NEW_PROFILE newer than cutoff, CLAIM_EXISTING; second run no-op; redrive (`redriveUnsentAccountNotices`) enqueues nothing for purged rows.
6. Docs: `docs/deployment-env-reference.md` section "Tự đóng hồ sơ chờ quá hạn": what it does, set days, switch to "Chạy thử", read result in Bull Board / worker log (`pending-registration-retention`), then "Bật"; how to stop (set "Tắt"); irreversible: closed rows are not reopened, erased fields not recoverable. Phase 39 note: "Retention: shipped switched off (phase 07.4 of plan 261204-1108); owner decides days and turns on".

### 07.5 Optional
1. `docs/match-results.md` live-point section: one line "Sau khi mở lại một trận đã quyết định, điện thoại không hoàn tác được điểm quyết định; BĐH sửa ván ở màn nhập tỷ số." Skip if the section already says it.

## Todo
- [x] 07.1 test precondition fix (bystander admins off/on)
- [x] 07.2 API: `matchFinished`, guard, `applyProgressGames` returns change, `finishedAt` in state + contract
- [x] 07.2 API e2e: finish → POINT 409 MATCH_FINISHED with state.finishedAt; SET 409; UNDO 200; unfinish → POINT 200; deciding tap after unfinish stamps finishedAt; UNDO of deciding tap → answer `finishedAt: null`; decided match still answers MATCH_ALREADY_DECIDED
- [x] 07.2 admin: TapBlock `finished`, notice, page/bar wiring, node tests, browser spec
- [x] 07.3 N2 listeners, N3 batch keys + issueGame, N5 404 rule, flush-plan tests
- [x] 07.4 settings file + test, registry/index, processor + real-DB test, scheduler wiring
- [x] Docs: match-results, umpire guide, deployment-env-reference, phase 39 note, changelog
- [ ] ui-consistency:adjusting run by implementer before 07.2 UI edit (checklist below); ui-consistency:verifying after
- [x] code-reviewer; affected-only gate; browser spec for umpire

## Success Criteria (targeted tests, `_test` DB, affected-only per tiered gate)
- `pnpm --filter @kamito/api exec vitest run test/session-lifecycle.e2e-spec.ts` green twice in a row on the DB that showed "got 4"; `SELECT count(*) FROM "User" WHERE role='ADMIN' AND "isActive"` same before/after.
- `pnpm --filter @kamito/api exec vitest run test/live-point-guards.e2e-spec.ts test/live-point-scoring.e2e-spec.ts test/live-point-round2.e2e-spec.ts test/live-point-scoring-decide-and-public.e2e-spec.ts test/live-point-desk-override.e2e-spec.ts test/match-finish-and-duration.e2e-spec.ts test/schedule-forecast.e2e-spec.ts src/modules/match-results/match-play-end.test.ts` green (new lock cases included).
- `pnpm --filter @kamito/admin test` (node: live-point-view, live-point-flush-plan) + `typecheck` + `lint` green; `node test/browser/umpire-finish-lock.browser.mjs`, `umpire-point-scoring.browser.mjs`, `score-drawer-hardening.browser.mjs` green at 360/390/1440.
- `pnpm --filter @kamito/shared test` (data-retention-settings) and `pnpm --filter @kamito/worker exec vitest run src/public-mail/pending-registration-retention.test.ts src/public-mail/registration-payment-expiry.test.ts src/public-mail/account-notice-redrive.test.ts` green.
- With defaults, a fresh worker boot performs zero writes from the new job (mode `off`).
- Every touched source file < 200 lines.

## UI consistency checklist (07.2 only; 07.3/07.4 have no visual change — 07.4 setting rows render through the existing settings page)
- Reuse, do not invent: block message goes through `UmpireAlertSlot` (reserved height, antd `Alert type="warning" showIcon`), same as `stopped`/`needs-set`; no new component, no new CSS.
- Copy: Vietnamese, same nouns as the bar ("Kết thúc trận", "Hủy kết thúc"); sentence ends with a period like other `BLOCK_TEXT`.
- Disabled state: +1 columns use existing `disabled={live.block !== null}`; "Sửa tỷ số ván" uses toolbar `canEdit`; "Hoàn tác" stays enabled.
- No layout shift: alert slot already reserved; bar row height 56 px unchanged; +1 columns position checked in browser spec.
- Touch targets ≥ 48 px unchanged; 360 px no horizontal overflow.
- a11y: the alert text is visible text (no title-only hint); +1 buttons disabled → screen readers announce disabled.
- Verify at 360x640, 390x844, 1440 (desk drawer unaffected).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| 07.2 umpire forgets "Hủy kết thúc" and taps → refused | M×M | Warning text in alert slot names the button; guide updated; bar is right under the toolbar |
| 07.2 desk finishes while phone has queued taps → queue dropped | L×M | Notice states count dropped (existing resync path); taps after a finish are wrong by definition; desk can still correct |
| 07.2 stale `finishedAt` in POST answer blocks taps | M×H without step 4 | `applyProgressGames` returns the change; e2e asserts UNDO of deciding tap answers `finishedAt:null` |
| 07.2 older admin bundle vs new API | L×L | Old bundle ignores `finishedAt`; server 409 → generic resync notice; no crash |
| 07.3 N5 treats a real 404 as transient | L×L | Only code `MATCH_NOT_FOUND` stops; app 404s keep their code; back-off caps at 15 s |
| 07.4 irreversible erase of wrong rows | L×H | Off by default; dry-run first; predicate repeated in UPDATE; money rows excluded; real-DB tests for each exclusion; audit per row |
| 07.4 silent close surprises a registrant | L×M | Only ended events + ≥ 30 days; account page shows "Đã hủy"; owner decides before `apply` |
| 07.1 test leaves bystanders inactive on crash | L×M | Restore in `finally` before other steps; ids captured before change |
| Shared-file merge conflicts with parallel lanes | M×L | See Parallel-lane touches; edits are 1–2 append lines |

## Parallel-lane touches
- Shared files: `packages/shared/src/app-setting-registry.ts` (+2 lines), `packages/shared/src/index.ts` (+1 line) — club-ranking lane may add `ranking-settings` keys/exports; append-only, rebase trivially. `docs/project-changelog.md` append-only.
- Not touched: client i18n dictionaries (`apps/client/src/i18n/*`), client shell/PWA files, draw pages, ranking-engine. All new copy is inline admin Vietnamese or setting labels.
- `packages/shared/src/live-scoring-contract.ts` is touched only here.

## Rollback
- 07.1: revert test commit.
- 07.2: revert commit; contract field is optional, no data written differently (only refusals). Mid-day hotfix alternative: none needed — unfinish restores tapping.
- 07.3: revert commit (client only).
- 07.4: set mode `Tắt` (instant, no deploy); code revert removes the job; already-closed rows stay closed (audit lists ids: `action IN ('registration.retentionClose','playerClaim.retentionClose')`).

## Security Considerations
- 07.2: no new route; existing scope (`assertMayWrite`, UMPIRE own match) runs before the new guard; 409 `state` same shape as other 409s.
- 07.4: settings editable only via existing admin settings permission; job is SYSTEM actor; audit holds status only, never gender/birth date/answers; logs ids/counts only; no mail sent; no object deletion (receipts stay with receipt retention).
- 07.1: test touches `_test` DB only (kit guard).

## Next Steps
- After merge: run full browser gate once before `main` (tiered gate).
- Owner: choose retention days and origin, review one dry-run result, then switch to "Bật". Until then phase 39 retention stays "shipped off".
- If owner later wants taps after finish allowed, a boolean setting can gate step 07.2-API-2 (default would then be decided by owner).

## Decisions
- D07-1: 07.1 fixed in the test (precondition), production last-admin guard untouched.
- D07-2: M1 treated as a clear bug fix (inconsistent state: table shown free while points are scored; guide already says to press "Hủy kết thúc"), so no setting. UNDO stays allowed while finished; decided matches keep `MATCH_ALREADY_DECIDED`.
- D07-3: `canEnter` unchanged; lock is a separate `finishedAt` signal + client block `finished`.
- D07-4: L1 fixed through `AdminLiveState.finishedAt` (idle poll keeps it fresh) + reload after own finish; detail query stays as fallback.
- D07-5: `MATCH_FINISHED` is a resync code, not a stop code.
- D07-6: N2 mitigated (wake/storage beat), not eliminated; N3 matches batch keys + `issues[0].game`; N5 stops only on `MATCH_NOT_FOUND`.
- D07-7: Purge closes rows (CANCELLED / REJECTED) instead of deleting; `cancelReason` NULL; silent (`notifiedAt` set); money rows excluded; origin = event end (registrations) / createdAt (claims); default mode `off`, days default 365 (placeholder, owner decides before `apply`).
- D07-8: 07.5 no code: all 04a/04c-1 Lows verified closed on `main`.

## Unresolved Questions
1. M1: owner OK with refusing taps after "Kết thúc trận" without a setting (project rule says new behaviour behind a switch unless a clear bug)? If not, add boolean `liveScoring.refuseTapsAfterFinish` (default per owner).
2. Retention days and time origin (phase 39 gate 3) still not chosen by owner; 365 days is only a placeholder while mode is `off`.
3. Should the purge also clear `Registration.answers` (phone numbers) and `partnerFullName`/`proposedFullName`? Plan keeps phase 39 scope (gender + birth date only).
4. Should a purged registrant get an email? Plan: no.

## PM sync — 2026-12-09

Implementation, retained real-DB retention tests, affected browser coverage and docs are closed by V5 gate. Owner decisions in phase 08 supersede the earlier “without a setting” question: finish lock exists and defaults true; retention days are adjustable (30–3650), mode stays off until ops dry-run/apply. Paid pending registrations remain excluded and need a separate policy. Complete independent UI-checklist verification is still open.
