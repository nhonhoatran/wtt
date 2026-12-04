# Code review: P33b, the admin tie drawer (line-ups, rubbers, standings column, tie sheets)

Worktree: `F:/wtt-wt/p33b` (branch w7/p33b, on main 57a9738, uncommitted).
- 11 files modified, 12 untracked.
- Spec: `phase-33b-admin-tie-drawer-rubbers-standings-and-sheets.md`.
- Checked against: checklist W7 (E)–(H); the 32b API (`tie-guards.ts`, `tie-lineup.service.ts`, `tie-rubber.service.ts`, `tie-view.ts`, `match-sheets.service.ts`); `@kamito/shared` (`team-contract.ts`, `team-tie-formats.ts`, `team-tie-score.ts`); the Lead follow-up in the p32b review.

## Verdict
**Approve after the Important fixes.** Nothing is critical.
- **Contract:** the code matches the real API:
  - the DTOs, `expectedVersion` handling and error shapes;
  - the rubber states;
  - the umpire scope.
- **No regressions:** singles and doubles are unchanged, and `match-drawer-body.tsx` was not touched.
- **Rules:** every file is under 200 lines (largest: `match-sheets-print-page.tsx` at 191), and there are no invisible characters (all files are NFC).
- **Tests:** typecheck, lint and 241/241 unit tests are green. The tie spec passes 8/8 and the regression specs pass 42/42.
- **Important fixes:** five, all small and all client-side:
  1. the back-guard copy;
  2. free-doubles rubbers can be opened with no pair picked;
  3. an empty "Lưu" starts a rubber and locks its slots for good;
  4. switching rubbers silently drops typed games;
  5. the rubber abandon modal hides a version conflict.

## Critical
None.

## Important

### I1. The back guard names a button the tie drawer does not have (Lead asked for the exact fix)
- **Where:** `use-drawer-back-guard.ts:6`. `DISCARD_CONTENT` = `… Bấm "Lưu nháp" trước nếu muốn giữ lại.`
  - It is used by the hook's Back/link prompt (`:23`) and by the drawer's close and prev/next prompt (`match-score-drawer.tsx:79`).
  - The tie panel's button is "Lưu" (`tie-rubber-score-panel.tsx:123`).
- **Repro:** open a tie, tap "Nhập" on rubber 1, type 11 in one cell, then press the drawer's ✕ or "Trận sau". The prompt says "Lưu nháp", and there is no such button.
- **Exact fix:**
  1. In `use-drawer-back-guard.ts`, add
     `export const TIE_DISCARD_CONTENT = 'Tỷ số vừa nhập chưa được lưu và sẽ mất. Bấm "Lưu" trước nếu muốn giữ lại.';`
  2. Change the signature to `useDrawerBackGuard(isDirty, onLeave, content: () => string = () => DISCARD_CONTENT)`.
  3. Use `content: content()` at `:23`. It is a getter, like `isDirty`, because the hook runs before the detail query in the drawer.
  4. In `match-score-drawer.tsx`, define `const discardContent = () => (queryClient.getQueryData<MatchDetail>(matchDetailKey(matchId))?.tie ? TIE_DISCARD_CONTENT : DISCARD_CONTENT);`.
  5. Pass it as the hook's third argument, and use `content: discardContent()` at `:79`.
- **Test:** add one browser assertion in `tie-score-entry.browser.mjs`: type a game, press ✕, and expect the text `Bấm "Lưu" trước`.

### I2. A free-doubles rubber (D1/D2) shows "Nhập" before the pair is picked, and every write then fails with LINEUP_MISSING
- **Where:**
  - `tie-rubber-labels.ts:29-32`: `lineupsReady` checks singles slots only. That is correct for the alert.
  - `tie-rubber-labels.ts:38-41` and `tie-drawer-body.tsx:57`: `canEnterRubber` does not check that the rubber has players.
- **API:** `tie-rubber.service.ts:52-53` refuses with 409 `LINEUP_MISSING` when either side has an unset slot. In that case `tie-view.ts:62,68` returns `side1Players: []`.
- **Repro:**
  1. Use FOUR_SINGLES_ONE_DOUBLES. Save A/B and X/Y, but no D1/D2.
  2. Confirm rubbers 1 and 2.
  3. The drawer opens rubber 3 by itself (`onWritten` → `nextRubber`). The title reads "Trận 3 · — – —", and the grid is enabled.
  4. "Lưu" or "Chốt trận 3" shows the toast "Chưa đủ đội hình cho trận con 3". Nothing on screen points to "Đôi 1/Đôi 2" in the line-up.
- **Fix:**
  1. In `canEnterRubber`, require `rubber.side1Players.length > 0 && rubber.side2Players.length > 0` (widen the `Pick` accordingly).
  2. In `TieDrawerBody`, when `tie.nextRubber`'s rubber has no players, show `Alert type="info" showIcon` "Chọn cặp đôi (Đôi 1, Đôi 2) của hai đội trước trận {n}", next to the existing line-up alert.
  3. Add a unit case in `tie-rubber-labels.test.mjs`.
  4. The browser mock is FIVE_SINGLES only. Parametrise `PRESET` in `tie-score-entry-support.mjs`, or add one 4S1D test.

### I3. "Lưu" on a SCHEDULED rubber with nothing typed starts the rubber and locks its slots for good
- **Where:** `tie-rubber-score-panel.tsx:122`. `disabled={actions.busy || (!dirty && rubber.state !== 'SCHEDULED')}` leaves "Lưu" enabled on an untouched SCHEDULED rubber.
- **What happens:** the API (`tie-rubber.service.ts:63-72`) makes the rubber LIVE with `games: []`, so its slots join `lockedSlots`.
  - There is no rubber un-start in v1, and a started slot cannot be corrected (Lead v1 decisions in the p32b follow-up).
  - So one stray tap after "Nhập" freezes A and X, even if the line-up was wrong.
- **Fix:** disable "Lưu" until something is typed: `disabled={actions.busy || !dirty}`.
  - This also covers LIVE rubbers, where `dirty` is the right rule already.
  - Starting a rubber then happens only with games entered, or by "Chốt".
  - Optional: if the desk wants an explicit "start", gate it behind a `confirmAction`: "Bắt đầu trận {n}? Thứ tự {A} – {X} sẽ không đổi được nữa".

### I4. Opening another rubber silently drops the games typed in the open one
- **Where:**
  - `tie-drawer-body.tsx:91`: `onOpen={setOpenNumber}`.
  - `tie-rubbers-table.tsx:31`: every row's button calls it.
  - The panel remounts by key (`tie-drawer-body.tsx:94`), and its unmount effect clears dirty (`tie-rubber-score-panel.tsx:53`).
- **Repro:** "Nhập" on rubber 2, type 11-5 and 9-11, then tap "Xem" on rubber 1. Rubber 2's draft is gone, with no prompt. The drawer's close and prev/next do prompt.
- **Fix:** in `TieDrawerBody`, keep a dirty ref (wrap `onDirtyChange`). Make `open(number)` go through the same `useConfirmAction` discard prompt as `match-score-drawer.tsx:74-84` (title `DISCARD_TITLE`, okText "Bỏ và chuyển trận") when the ref is set. Pass `open` to the table instead of `setOpenNumber`.

### I5. The rubber abandon modal hides a version conflict: the button "does nothing"
- **Where:** `tie-rubber-score-panel.tsx:138-149`. It passes `problem={null}` and `onReload={() => setAbandoning(false)}`.
- **Why it is invisible:**
  - On `MATCH_VERSION_CONFLICT`, `useTieActions` sends no toast (by design, `use-tie-actions.ts:60`). It sets `conflictText` instead, and the drawer renders it at the top (`tie-drawer-body.tsx:83`), behind the modal mask.
  - `write` returns early on `null`, so the modal stays open.
- **Repro:** open rubber 1, then bump the version from another device. Choose "Trận không đấu đủ…", then "Bỏ cuộc" and a side, then "Chốt kết quả". The spinner stops and the modal stays, with no message.
- **Fix:**
  1. Pass `problem={actions.conflictText ? { kind: 'conflict', text: actions.conflictText } : null}`.
  2. Add a panel prop `onReload` that the drawer wires to its `reload` (which already clears the problem and bumps `reloads`), and use it in the modal.
- Non-conflict refusals still toast over the modal, which is acceptable.

## Minor
- **M1. Unsaved line-up picks are not covered by the dirty or back guard.**
  - `LineupColumn` keeps `picked` locally, so closing, navigating or Back drops them silently.
  - A reconcile or refetch that changes that side's saved slots also remounts the column by its key (`tie-lineup-editor.tsx:33`). Note that `teamLineups` has no `orderBy` in `tie-view.ts:102`, so the `JSON.stringify` key depends on row order. Sort the entries before stringifying.
  - Optional: report `!sameSlots(picked, saved)` through `onDirtyChange`.
- **M2. The line-up Select offers players already picked in another singles slot.**
  - The API refuses with 422 LINEUP_INVALID "Một VĐV chỉ đánh một vị trí đơn", and the toast shows it.
  - Optional: mark the option `disabled` when it is used in another singles slot of the same column, and do the same for D1 = D2.
- **M3. Phone and a11y focus.**
  - After "Nhập" on a SCHEDULED rubber, nothing scrolls to or focuses the panel (`autoFocusFirst` only when not SCHEDULED). At 390 px it opens below the line-ups and the table, off screen.
  - After a non-deciding confirm, the focused "Chốt trận n" is unmounted, so focus falls to `body`.
  - Fix: give the panel title an `id` and `tabIndex={-1}`, then `scrollIntoView({ block: 'nearest' })` and `focus()` it on mount.
  - The row buttons are all named "Nhập" or "Xem". Optional `aria-label={`Nhập trận ${n}`}`; the specs match by substring, so they still pass.
- **M4. "Xem" on a SCHEDULED rubber the user cannot enter opens an empty panel (title only).**
  - Either show "Chưa thi đấu" in the read-only branch when `rubber.games.length === 0 && !rubber.winnerSide`, or give no button for that state.
- **M5. A re-confirm needs no change.**
  - With the amend right, "Chốt trận n" on an OFFICIAL rubber is enabled even when the draft equals the saved result. The re-confirm writes an audit row and bumps the version.
  - Consider `disabled` when `official && !dirty`, except on a reopened, still-decided tie, where an unchanged re-confirm is how the tie closes again. There, add an info Alert "Chốt lại một trận con để đóng trận đồng đội" so the desk knows what to do.
- **M6. The same label means two things.**
  - "Trận không đấu đủ…" is the whole-team WO/DQ before a rubber is open (`tie-drawer-body.tsx:106-110`) and a rubber RETIRED/WO inside the panel.
  - Opening rubber 1 hides the whole-team action.
  - Consider "Cả đội không đấu…" for the drawer-level button.
- **M7. Formatting.** `match-sheets-print-page.tsx:65` reads `isDense(sheet) ?\`…` with a missing space (prettier).
- **M8. Mock fidelity gaps.** `tie-score-entry-support.mjs` `write()` models the version, LINEUP_SLOT_LOCKED, RUBBER_OUT_OF_ORDER and the decision. It never produces:
  - TIE_DECIDED;
  - LINEUP_MISSING;
  - FORBIDDEN (confirm or amend right);
  - 422 SCORE_INVALID or VALIDATION_FAILED;
  - 422 LINEUP_INVALID;
  - the refusal of progress on an OFFICIAL rubber (`MATCH_STATE_INVALID`);
  - the reset of LIVE rubbers on decision;
  - real `games1/games2` for a WALKOVER (the mock gives 0-0).

  The shapes that are modelled do match the API: `{error:{code,message,fields?,currentVersion?}}`, 409 for every tie refusal, and `{data: MatchDetail}` with `tie` on success. RUBBER_OUT_OF_ORDER and the 422 path have no test. Add one test that a TIE_DECIDED or RUBBER_OUT_OF_ORDER toast shows the API sentence. Also cover I2 (4S1D preset).
- **M9. `onStarted` is not passed to `TieDrawerBody`.** The first progress save starts the tie. `useTieActions` invalidates the list (`matchesKey`) but not `scheduleKey(eventId)`, which `match-start-button.tsx:18` does invalidate. A schedule board open in another tab of the same SPA shows the tie as not started until its own refetch. Add `scheduleKey(eventId)` to `invalidate`.
- **M10. Spec drift (acceptable).** The spec listed `results-workspace.tsx` (`nextOnTable` stays on the tie). The implementation keeps the drawer on the tie by calling `onConfirmed` only once the tie is OFFICIAL (`tie-drawer-body.tsx:68-72`). That gives the same behaviour with no workspace change. Record it in the phase file.

## Verified
- **DTOs:**
  - `PUT /lineup` sends `{side, slots, expectedVersion}`. It replaces the whole side, and locked slots are sent back unchanged because `picked` starts from `saved`.
  - `PUT /rubbers/:n` sends `{games, resultType ∈ NORMAL|RETIRED|WALKOVER, winnerSide?, confirm, expectedVersion}`. Both types come from `@kamito/shared` and match `saveLineupBody` and `saveRubberBody`.
- **Versions:**
  - `base` is advanced by every landed write (tie and match actions) and by reload.
  - A background refetch does not advance it, so a foreign write becomes a conflict, not an overwrite. This is the intended pattern.
- **Error handling:**
  - `MATCH_VERSION_CONFLICT` shows the conflict Alert with "Tải lại", which clears the problem, refetches and remounts the panel.
  - Other refusals toast the API's `message`: LINEUP_SLOT_LOCKED, RUBBER_OUT_OF_ORDER, TIE_DECIDED, LINEUP_MISSING, FORBIDDEN, MATCH_NOT_ASSIGNED, RESULT_TYPE_NOT_ALLOWED, SCORE_INVALID (its message is the first issue) and LINEUP_INVALID (its message is the field sentence).
  - Every 409 first runs `reconcile`. `tieWriteLanded` refuses unless the version moved and the state matches the write, and the fresh read also refreshes the cache.
- **Rubber states:**
  - SCHEDULED, LIVE and OFFICIAL use the `MATCH_STATUS_*` tags.
  - NOT_PLAYED shows a default Tag "Không thi đấu" and no button.
  - "Nhập" is offered on the next or a LIVE rubber, and on an OFFICIAL rubber only with `matches.amend` while the tie is open. This mirrors `tie-rubber.service.ts:43-58,83`.
  - "Lưu" is hidden on OFFICIAL rubbers, which the API refuses.
  - The rubber abandon offers RETIRED/WO by role (an umpire gets RETIRED only, and only on a LIVE rubber). The whole-team abandon offers WO/DQ, only before any rubber leaves SCHEDULED, with `games: []`, matching `assertTieConfirmAllowed`, and never to an umpire.
- **Line-up slots:**
  - FIVE_SINGLES and DOUBLES_FIRST use A/B/C and X/Y/Z.
  - 4S1D and SDS use A/B plus Đôi 1/Đôi 2 against X/Y plus Đôi 1/Đôi 2 (`slotTitle`).
  - The order text reads `A – X`, `BC – YZ` or `Đôi`, the same as `match-sheets.service.ts:21`.
  - Locked slots render as text.
- **Umpire scope:**
  - `canEnter` = `matches.update` && not official && ready && not foreign && `detail.canEnter !== false`.
  - On a foreign tie, the umpire sees text only and no writes are sent (browser test).
- **After each write:**
  - The detail cache is set from the response, and the list is invalidated.
  - A non-deciding confirm opens `nextRubber`.
  - The deciding confirm toasts "Đã chốt trận đồng đội 3–1", then `onConfirmed(tableId)` runs `openNext` as for matches.
  - Reopen and whole-team WO/DQ go through `useMatchActions`. Its responses come from `MatchQueryService.detail`, which includes `tie`.
  - `scheduling.service.ts:66` returns `toMatchDetail` without `tie`, but no admin code writes that response into `matchDetailKey`, so the drawer cannot flip to the singles body.
- **Singles and doubles unaffected:**
  - `match-drawer-body.tsx` is untouched.
  - The drawer switch is `match.tie ? Tie : Match`, and `tie` is null or missing for other matches.
  - The versus caption defaults to the old text.
  - The abandon modal's `allowed` defaults to all three types, so the filter is a no-op.
  - The start button is hidden only for `isTie` (the API refuses a tie start with TIE_USE_RUBBERS).
  - Group and best-placed cards now take `ENTRY_NAME_TITLES[kind]`, so doubles reads "Cặp" by checklist (G). "Trận con" appears only for TEAM, right after "Thắng-Thua".
  - On the sheets page, non-tie sheets keep the same table, and only tie sheets get the dense class.
- **Test runs (worktree, `NODE_ENV=test`, Git `usr\bin` on PATH, no DB touched):**
  - `pnpm --filter @kamito/admin typecheck`: OK.
  - `lint`: OK.
  - `test`: 241/241.
  - `tie-score-entry.browser.mjs`: 8/8.
  - `phone-score-entry`, `phone-score-entry-quick`, `officials-assignment`, `knockout-formats` and `auto-schedule`: 42/42.
- **Flaky "quick mode is remembered" (`phone-score-entry-quick.browser.mjs:25-41`):** this is pre-existing and unrelated to P33b.
  - It dates from ac8c08c.
  - None of its code paths changed: `game-score-phone-rows.tsx`, `game-score-inputs.tsx`, `match-drawer-body.tsx` and `phone-score-entry-support.mjs` are untouched. The only shared edits (versus caption default, abandon `allowed` default, drawer switch) are no-ops for a singles match.
  - The cause is a test race. After the winner click, the loser input is focused in `setTimeout(…, 0)` (`game-score-phone-rows.tsx:83`), but the test types at once (`type(page,'9')`), unlike `typeGameInto`, which awaits `toBeFocused()`. It then asserts focus with a non-retrying `page.evaluate(...)` (`:34`), and reloads right after the switch click (`:27-28`).
  - It passed 4/4 runs alone here.
  - Fix (own `test:` commit): `await expect(cell(page, 0, 1)).toBeFocused()` before each `type`, and turn `:34` into `await expect.poll(() => page.evaluate(...)).toBe(true)`.

## Unresolved
- I3: should the desk be able to start a rubber explicitly with no score ("Bắt đầu" with a lock warning), or only by typing a score? The fix above assumes the latter.
- Re-confirming an OFFICIAL rubber asks no reason, while a singles amend does (`amend-scores` takes a reason). The API does not require one. Is that acceptable for v1 (W8)?
- The tie sheet at best of 7 (9 columns on half an A4 page) is not covered. The spec test checks only best of 5.

**Status:** DONE_WITH_CONCERNS
**Summary:** P33b matches the 32b API contract, does not regress singles or doubles, and all tests are green (typecheck, lint, 241 unit, 8 tie and 42 regression browser tests). Five Important client fixes remain: the back-guard copy ("Lưu nháp" should be "Lưu", exact fix given), free-doubles rubbers can be opened with no pair, an empty "Lưu" locks slots for good, switching rubbers drops typed games, and the rubber abandon modal hides a version conflict.
**Concerns/Blockers:** I1–I5 should be fixed before merge. The quick-mode flake is pre-existing (a test race) and is not caused by this phase.

## Lead follow-up (2026-12-04)
- I1-I5 and the listed minors were checked in the worktree diff and are present: tie-specific discard copy, doubles players required before rubber entry, "Lưu" disabled while not dirty, discard prompt when switching a dirty rubber, version conflict shown in the abandon modal with reload, duplicate line-up picks excluded, "Xem" hidden on an unstarted rubber, schedule refreshed after tie writes, `RUBBER_OUT_OF_ORDER` and `TIE_DECIDED` covered, reopened-but-decided hint, print-page spacing, and the quick-mode flake fix.
- Open questions: I3 stays "score typed to start"; re-confirming an official rubber asks no reason (v1); a best-of-7 tie sheet is left for W8.
- Final checks on the worktree: admin typecheck and lint clean; admin unit tests 243/243; browser specs (tie-score-entry x3, phone-score-entry x6, officials-assignment x2, knockout-formats, auto-schedule, score-drawer-hardening, results-refresh, umpire x2) 139/139, zero skipped; invisible-character scan clean; all touched files under 200 lines.
