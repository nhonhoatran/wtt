# Code review: P11 score drawer hardening

Worktree F:\wtt-wt\p11 (w1/p11-score-drawer, base 1e49206), not committed. Read-only review; probes ran from the scratchpad.

## Verdict
Score **7.5/10**. The API is correct and small. Most of the drawer is well built (base tracking, stored draft, reconcile, row buttons, modals). Two confirmed self-conflict paths break the success criterion "no false 'người khác' after a lost response". **Not safe to commit yet**: fix I1 (one line) and I2 (small), then commit.

## Checks run (DB target kamito_tt_w1p11_test)
- API e2e: auto-start, amend-and-progress, concurrency, match-results, cache-tags-coverage: 5 files, 32/32 pass.
- Admin unit: 155/155. Typecheck + lint (admin, api): clean.
- Browser score-drawer-hardening (NODE_ENV=test, --test-concurrency=1): 16/16, run twice, no flakes.
- Scratch probe (`race.probe.mjs`, mock server that enforces `expectedVersion`): confirmed I1 and I2 below.

## API (match-progress.service.ts:36-62): OK
- Auto-start only when the match is SCHEDULED and at least 1 game is sent. `[]` is still 409. `assertReady` covers BYE, voided, pending walkover and missing sides. Audit order is `match.start` (`via: 'saveProgress'`), then `match.saveProgress`. There is one version bump, inside the same tx and lock.
- Permission is `matches.update`, the same as `/start`. RESULTS_OPERATOR passes (the e2e uses it). Confirm from SCHEDULED is unchanged. Tags: saveProgress uses the same tags as start.

## Critical
None.

## Important
**I1: Enter-submit during an in-flight auto-save causes a self 409 ("Trận vừa được cập nhật bởi người khác").**
- Code: match-drawer-body.tsx:93-101 (`submit` has no busy guard; `body` and `expectedVersion` are captured when the prompt opens). game-score-inputs.tsx:43-47 (Enter calls `onSubmit`). The inputs stay enabled during auto-save (body:151).
- Probe: BO3, the auto-save of game 1 hangs 2.5 s. Typing game 2 and pressing Enter opens the confirm prompt. Clicking OK sends confirm@v3 after the save landed at v4 → 409 → reconcile: not OFFICIAL → conflict alert. Clicking the button is safe because it shows `loading` while busy.
- Fix: in `submit`, add `if (actions.busy || autoSave.saving) return;`. Optionally, have `onConfirm` re-read the base version through a ref when the only change was our own landing.
- Related (P04 hook): two concurrent `run()` calls share one `running` flag, so the first one to settle clears `busy` while the second is still in flight. The guard above avoids the case.

**I2: an auto-save that lands but whose response is lost makes the next write a false "người khác" conflict.**
- Code: match-write-reconcile.ts:25-34 together with use-auto-save-progress.ts:45 and body:95.
- Probe: the save of game 1 commits (v4), then the response is aborted and the reconcile GET also fails, so the user sees "Mất kết nối". The user types game 2 and moves to game 3. Auto-save sends v3 with [g1, g2] → 409 → fresh v4 with [g1] ≠ sent → "Trận vừa được cập nhật bởi người khác". "Tải lại" then replaces the draft, so game 2 must be typed again. Confirm in the same state fails the same way. A focus refetch in the same state shows the "Trận đã đổi trên máy khác" banner for our own write.
- Fix (in two places):
  - (a) Body effect at :66-70: when `latest` is newer, LIVE, and its games are a prefix of `analysis.entered`, call `setBase(latest)` and keep the draft (no banner).
  - (b) Reconcile for save-progress and confirm: when the fresh copy is LIVE at a higher version and `fresh.games` is a prefix of `body.games`, resend once with `fresh.version`. Nothing on the server is overwritten, so this is not a blind resend. Add a browser test for both.

## Minor
- M1, use-stored-score-draft.ts and match-draft-storage.ts:14: drafts are not keyed by user and are not cleared on explicit logout (auth-provider.ts:39). On a shared desk device, the next account that has `matches.confirm` is offered the previous person's typed scores. The data is scores only, so the impact is low. Fix: clear `kamito.admin.results.draft.*` in `logout` (not on idle re-login), or put the user id in the key.
- M2, match-draft-storage.ts:52-60: expiry is only checked when that match is opened. Entries for matches that later turn OFFICIAL (where `enabled` is false, so they are never read) stay forever. Fix: sweep expired `draft.*` keys once when the drawer mounts.
- M3, body:65-70 and :135: during an in-flight own write, a focus refetch or the reconcile `fetchQuery` can make `latest` newer than `base` before `onLanded` runs. The "máy khác" banner then flashes briefly. Fix (a) under I2 also covers this.
- M4, amend-scores-modal.tsx:42-43: when the user lacks reopen and the code is MATCH_WINNER_CHANGED (a 409, so kind `conflict`), MatchProblemAlert falls back to a "Tải lại" action. That action closes the modal and drops the typed amendment. Pass `action={null}` or a no-op when `needsReopen && !canReopen`.
- M5, results-match-columns.tsx:82: until P10 passes `onOpen`, the "Thao tác" column renders empty cells for LIVE and OFFICIAL rows. This is fine once merged with P10. Make sure P10 calls `resultsColumns(tz, nextId, onOpen)`.
- M6, use-match-actions.ts:79: the hook now shows the success toast and the warnings together. HEAD showed the warnings instead of the toast. This follows the P04 contract, but it is a behaviour change.
- Docs: the `docs/match-results.md` lifecycle line (`SCHEDULED ──save-progress (≥1 ván)──> LIVE`) is still pending (planned after group D).

## Verified OK
- Stored draft: restored only when the version matches (checked again at OK time), the length equals bestOf, and it differs from the server copy. Expiry is 24 h. Malformed or blocked storage reads as none. Persisting pauses until the prompt is answered. It is cleared on confirm, rewrite, discard ("Bỏ và đóng"/"chuyển trận"), banner reload and a clean state. Back without the guard keeps it, as intended.
- A dirty draft is never overwritten by a refetch; a clean one takes the newer copy silently. The banner is hidden while a conflict alert shows.
- Auto-save: only one request in flight; it is based on `base.version`; a game left meanwhile is re-checked after the save lands. It skips the unfinished game and any game with errors. It fires only when focus moves to a cell of another game, so it cannot swallow a button click. Permission gating is `update && confirm`.
- Reconcile never reports "Đã lưu" when the version has not moved. For start, reopen and un-start it accepts another operator's identical state change; the target state is the same, so this is acceptable.
- Row "Bắt đầu" and "Nhập": stopPropagation on click and keydown, native buttons (keyboard OK), `loading` blocks double taps, the list and detail keys are invalidated, and errors are toasted. Each breakpoint renders only one copy of the button.
- Abandon errors show inside the modal, which stays open (`loading: busy`). The operator who lacks reopen sees the info Alert and the copyable absolute link. `useApiMutation` usage matches P04 (busy through settle, one re-login retry, `stepUp` for reopen only).
- Files are < 200 lines (body 197). The tests are real: the browser suite uses the real admin route with HTTP-only mocks.

## Unresolved questions
1. For I2, should the fix be (a) alone (no false banner on refetch), or (a)+(b) (also no false conflict on the next write)? Recommend both.
2. M1: is clearing drafts on explicit logout acceptable to the user? Idle re-login must keep them.

## Re-review (after the I1/I2/M1/M2/M4 fixes, rebased on 7691364)
Verdict: **8.5/10. One must-fix (R1, a one-line change), then safe to commit.**

Checks: admin typecheck and lint clean; admin unit 165/165; score-drawer-hardening 22/22 twice; results-refresh (P10) 10/10. Scratch probe, all modes, with a mock that enforces `expectedVersion`:
- enter: the prompt no longer opens while a save is in flight; no self 409. I1 is fixed.
- click: blocked while busy, as before.
- lost: the save of game 1 commits but its response is lost; the next save gets 409 and is resent once on v4; server holds 2 games; no alert. I2 is fixed.
- clean (new): **R1 reproduced**, see below.

Answers to the lead:
1. **Can I2b overwrite another operator's scores?**
   - `ownSaveLanded` (match-write-reconcile.ts) needs: save-progress or confirm, fresh LIVE, newer version, at least 1 game, and fresh games a prefix of what we send.
   - Another operator's different game 2 is not a prefix, so no resend. A confirmed match is OFFICIAL, so no resend. Un-start gives SCHEDULED, so no resend. A walkover sends `games: []`, so no resend.
   - Residual (informational): if the other operator deliberately shortened the list, for example by deleting a wrong game 2, our resend puts it back. Their scores are not lost, but their deletion is. Acceptable.
2. **Loop or double resend?** No. The resend runs inside `reconcile`, which runs once per `mutationFn` and does not recurse.
   - If the resend itself fails (409, 422 or timeout), `useApiMutation` swallows it (`.catch(() => undefined)`) and shows the original 409 text.
   - If a resend that timed out still lands later, that is harmless: the next read shows it.
   - Minor: the resend's own error text is lost, and it has no re-login retry.
3. **Does M1 only clean up on explicit logout?**
   - `clearAllStoredDrafts` is in `authProvider.logout`. Refine calls that from:
     - the header "Đăng xuất" (explicit);
     - the re-login modal's cancel (the person chose to leave);
     - `useOnError` for a 401 with a code that does not allow re-login (forced: disabled or revoked account);
     - re-login `signOutToLogin` when no user is cached (rare).
   - `check()`'s `logout: true` does not call `logout` in Refine 5.0.12 (only `useOnError` does). So reloading after an idle expiry goes to /login with the drafts kept, and the idle re-login modal keeps them unless cancelled. Acceptable.

### R1 (must-fix): the confirm prompt re-reads the version at OK, so another operator's change is overwritten without a conflict
- match-drawer-body.tsx `submit` → `onConfirm` builds `{ expectedVersion: now.current.version, games }`. The games are captured when the prompt opens; the version is read at OK.
- If the draft was clean (all games already saved by auto-save or "Lưu nháp") and another operator saves while the prompt is open, a focus or visibility refetch makes `useScoreDraftState` take their copy silently, which moves `base`. OK then sends **our** games on **their** version.
- Probe "clean" (BO5): our games 11-5, 11-7, 11-4 were all saved (v5). The other operator changed game 2 to 11-9 (v6), and a visibilitychange happened while the prompt was open. Result: `confirm@6` was accepted, the match went OFFICIAL with 11-7, and their correction was silently lost. The prompt summary also no longer matched the screen.
- Fix: use the version captured when the prompt opens (`const expectedVersion = detail.version` inside `submit`). The busy guard at open already makes it correct. If our own save lands while the prompt is open, the 409 is resent once by I2b, so the ref is not needed. Alternatively, keep the ref but only when `now.current.status === 'LIVE' && gamesArePrefix(now.current.games, games)`; otherwise use the captured version. Add the "clean" scenario as a browser test.

### Minor (non-blocking)
- `onConfirm`'s `if (now.current.busy) return;` closes the prompt and does nothing, with no message. Enter while busy is also ignored without feedback. Either show `message.info('Đang lưu, thử lại sau giây lát')` or keep the prompt open.
- The other earlier items are resolved: M2 sweeps on drawer mount, M4 uses a null action, M5 is resolved because the workspace passes `setOpenId`. The body is 195 lines.
