# Code review — P22 phone score entry + conflict panel

Worktree `F:\wtt-wt\p22` (branch w3/p22, base 0853c0d), uncommitted. Reviewer: code-reviewer, 2026-12-01.

## Scope
- Admin: game-score-inputs.tsx, game-score-phone-rows.tsx (new), game-quick-entry.ts (new), match-conflict-panel.tsx (new), use-drawer-back-guard.ts (new), results-filters(-phone).tsx, match-drawer-body.tsx, match-score-drawer.tsx, amend-scores-modal.tsx, match-official-result.tsx, match-types.ts; tests phone-score-entry.browser.mjs, game-quick-entry.test.mjs, match-conflict-text.test.mjs, W1 score-drawer-hardening edit.
- API: match-query.service.ts, match-result-view.ts, admin-match-official-by.e2e-spec.ts.
- Checks run: admin + api typecheck/lint clean; admin unit 191/191; API e2e officialBy 2/2 on kamito_tt_w1p22_test; browser suites (see Metrics); 3 scratch Playwright probes (slowed save endpoint, expectedVersion-enforcing mock).

## Overall
Solid, well-split work; conflict panel, officialBy and back guard behave as specified. One blocking regression: the new `autoFocusFirst` effect re-fires when the first auto-save starts a SCHEDULED match, yanks focus back to game 1 and lets the next keystrokes silently rewrite and auto-save game 1 (phone AND desktop). The suspected confirm/auto-save race is not a data bug: the flake is the test's own assumption.

## Critical

**C1. Focus jumps back to game 1 when the first auto-save starts the match; next keystrokes silently overwrite game 1 and get saved.** `game-score-inputs.tsx:44-48` (effect deps `[autoFocusFirst]`) + `match-drawer-body.tsx:159` (`autoFocusFirst={detail.status !== 'SCHEDULED'}`).
- P11 auto-save "also starts a scheduled match" → base status SCHEDULED→LIVE → prop flips false→true → effect re-runs → 80 ms later `focusCell(0,0)` + `select()`.
- Probe (390 and 1440, SCHEDULED Bo5, save 200-300 ms): type game 1 `11`/`5` (phone auto-advance; desktop Tab) → focus at `1-0` → save lands → focus `0-0`. Typing game 2 `11` `7` then gives **game 1 = 11–7**, game 2 empty, and auto-advance's game-done save sends `save-progress v4 [11-7]` — server copy changed from 11-5 to 11-7 with no error shown (valid score).
- Also fires when another device starts the match while this drawer is open (phone keyboard pops unexpectedly), and after tapping "Bắt đầu" (that one is arguably wanted).
- Desktop regression too: before P22 the effect ran once on mount.
- Open-a-SCHEDULED-match-and-type is the normal match-day flow; no test covers it (all phone typing tests start LIVE).
- Fix: decide once at mount, e.g. `const focusOnOpen = useRef(autoFocusFirst)` and `useEffect(..., [])` reading the ref; if focus after "Bắt đầu" is wanted, do it from the Start success path, never from a status change. Add a browser test: SCHEDULED, type game 1, hold the save 300 ms, type game 2, assert game 1 unchanged and focus not on `0-0`.

## Important

**I1. Quick mode keeps a stale picked winner after the scores change elsewhere.** `game-score-phone-rows.tsx:38-40` (`picked[index] ?? typedWinner(...)`). Probe: quick pick An, loser 9 (11–9) → full mode, change to 9–11 → back to quick: segment shows **An Nguyễn** selected, loser box shows **11**, row label says `9–11`. Typing a loser now rebuilds the game with the wrong winner (11-x flips the game). Same after "Tải lại", "Giữ bản đã lưu", restore prompt, or remote reseed, since `picked` outlives the draft. Fix: derive the winner from the draft whenever both scores are filled (`typedWinner(game) ?? picked[index]`), or clear `picked[index]` when the game's draft changes outside `typeLoser`/`pickWinner`.

**I2. Flaky "3-1 win" tap test — root cause is the test, not a race.** `phone-score-entry.browser.mjs:125-128,145-147`. Probe with save delayed 1.5 s: game-1 save flying, games 2-4 typed → `left` queued → on landing, `gamesToSave` legitimately sends **all 4 games** (`save-progress v4 n=4`; the deciding game is allowed by `validateProgressGames`). `expect.poll(games.length).toBe(3)` then never holds; and if the click lands while a save is flying, the antd `loading` button swallows it, so the dialog wait times out. Verified correct behaviour in both probes: confirm sent once with the fresh version (`confirm v5 n=4`), all 4 games, no 409, no false conflict, nothing lost. No save can start while the confirm prompt is open (modal focus has no `data-cell`; quick `leaveGame` filters on `.ant-segmented, [data-cell]`). Fix the test: poll `>= 3`, then `await expect(confirmButton).not.toHaveClass(/ant-btn-loading/)` before clicking, drop the 300 ms sleeps.

## Minor
- M1. `shouldAdvance('0')` is false (`game-quick-entry.ts:22`): `0` cannot grow into another score (leading zero), so 11–0 / 0–11 needs a manual tap and no game-done save fires. Treat `'0'` as done.
- M2. Comment "more digits cannot make this a legal score" overstates: any 2 digits advances, so a 3-digit deuce (or 50-pt format deuce >99) cannot be typed without fighting the jump. L×L per risk table; reword the comment.
- M3. Conflict line for a WALKOVER/RETIRED official copy: probe shows `Đã lưu: 0–2 () · 14:05` — empty parens and no result type; and "Sửa theo bản của tôi" is offered though amend of a WALKOVER with games 422s (`WALKOVER_HAS_GAMES`). Show `RESULT_TYPE_LABELS` and hide amend unless `resultType === 'NORMAL'`.
- M4. After an amend, `officialBy` still names the original confirmer (`match-result.service.ts:51` is the only writer), so the panel's "· {tên} {HH:mm}" can credit someone who did not type the saved scores. Acceptable for "Chốt bởi"; note in docs.
- M5. `use-drawer-back-guard.ts:14-28`: unlike `ranking-rules-unsaved-guard.ts:15-26` no `dialog.destroy()` cleanup and no re-check of dirty when blocked. Double Back while the prompt is open was fine in probe (1 prompt, cancel restores URL and value; X close gives exactly one prompt). Back on a first-history-entry /results (QR / reload) leaves the document with no prompt (no `beforeunload`); stored draft still survives, so low impact.
- M6. Quick-mode switch resets to off on every drawer open (`useState(false)`), costing the 7th tap per match; consider remembering it per device.
- M7. Quick loser input: no `onPressEnter` (phone "Next" key does nothing), no `aria-invalid`. Paste of `11-5` into a cell becomes `115`.
- M8. `match-drawer-body.tsx:144` mis-indented (16 spaces); checklist §F asked for the panel to reuse `MatchProblemAlert`'s `action` prop, panel builds its own `Alert` (acceptable, deviation noted).
- M9. `results-filters.tsx:505` chip `Bàn ${table.label}`: `tableLabel` returns `displayName ?? code`; a displayName like "Bàn 1" gives "Bàn Bàn 1". Chip also hides that status/sub-event filters are active.
- M10. `scheduling.service.ts:64` calls `toMatchDetail(row)` → always `officialBy: null`; harmless today (no admin cache shares it) but the detail shape is now inconsistent.

## Verified OK
- quickGame: max(ppg, loser+winBy) agrees with `checkGame` for winBy 1..5, 11/21 pt, deuce (10→12-10, 20→22-20); switching modes keeps values; last quick game is sent with confirm (4 games in confirm body).
- Auto-advance waits on `1`/`2` (11-pt) and `1..3` (21-pt); non-digits stripped; backspace never advances; advance into a locked decided game is a no-op (`:not(:disabled)`).
- Conflict panel: only for `kind==='conflict'` with a fresher read (`latest.version > base`), else plain alert; single notice; LIVE copy "Đã lưu tạm" with keep-only; OFFICIAL + canAmend → amend opens with typed games on `latest.version`, stored draft cleared (stale-version draft would be dropped anyway); `!canAmend` → "Báo quản trị viên mở lại trận #N".
- officialBy: one extra `user.findUnique` only when OFFICIAL with `officialById`, `select: { name: true }` only, `matches.read`, works inside the write-runner tx; e2e green.
- Back guard: POP or path change only; drawer close/prev/next are REPLACE same-path → no double prompt; unmount/match switch resets the dirty ref.
- W1 test edit (`'5'`→`'1'`) keeps its intent (dirty draft + foreign newer copy → banner → Tải lại): `5` would auto-advance and auto-save on phone, removing the dirty state.
- Files < 200 lines (max 181 body, 146 inputs); tokens only.

## Metrics
- Typecheck/lint: admin 0, api 0. Unit: admin 191/191. API e2e officialBy 2/2.
- Browser: phone-score-entry + score-drawer-hardening 45/45 green (one run; the flaky tap test passed this time — see I2).

## Recommended actions
1. C1 fix + regression test (blocking).
2. I1 winner derivation.
3. I2 test hardening.
4. M1, M3 cheap fixes.

Score: 6.5/10 (8.5 once C1 is fixed).

## Unresolved questions
- Should a LIVE-vs-LIVE conflict also offer "keep mine" (rebase on latest and re-save)? Spec only defines it for OFFICIAL.
- Is focus after "Bắt đầu" desired on phones (opens keyboard)?
