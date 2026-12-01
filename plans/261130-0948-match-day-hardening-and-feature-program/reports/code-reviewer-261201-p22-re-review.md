# Re-review: P22 fix round (phone score entry + conflict panel)

Worktree `F:\wtt-wt\p22` (w3/p22, uncommitted). Re-review of [code-reviewer-261201-p22-phone-score-entry.md](code-reviewer-261201-p22-phone-score-entry.md). Reviewer: code-reviewer, 2026-12-01.

## Checks run
- DB target printed: `kamito_tt_w1p22_test`. Not needed in the end: the admin browser suites run on a Vite dev server with Playwright route mocks, so no DB/Redis/servers were started.
- Admin `typecheck` 0, `lint` 0, unit 195/195.
- `phone-score-entry` + `score-drawer-hardening` browser suites, one run: **53/53 green** (this includes the new C1 test at 390 and 1440 px).
- Source files all under 200 lines (largest: drawer-body 181, phone-rows 174, inputs 159).

## Verdict on the claimed fixes
| Item | Status | Notes |
|---|---|---|
| C1 focus jump | **Closed** | `game-score-inputs.tsx:44-49`: `useRef(autoFocusFirst)` + `[]` deps. See the path analysis below. |
| I1 stale quick pick | Closed | `winnerOf = typedWinner(draft) ?? picked`; picks dropped when the draft for that game is no longer what this component wrote (`written` ref + `[draft]` effect). Covers reload, keep-saved, reseed and restore. The effect returns `current` when nothing was dropped, so it causes no extra render. |
| I2 flaky test | Closed | Polls `>= 3` and waits for `not ant-btn-loading` before clicking (`confirmResult`). |
| M1 lone `0` | Closed | `shouldAdvance('0')` is true. |
| M3 walkover line / amend | Closed | Result-type label shown; amend only offered when `resultType === 'NORMAL'`. |
| M5 back guard | Closed (claim slightly overstated) | `dialog.destroy()` cleanup and `beforeunload` are both there. Dirty is re-checked when the navigation gets blocked, not while the prompt stays open. That is harmless. |
| M6 quick mode remembered | Closed | localStorage access is wrapped in try/catch, so it is SSR-safe and private-mode-safe. |
| M7 Enter / aria-invalid / paste | Mostly closed | See N1 for a gap in the paste fix. |
| M8 panel layout | Accepted | `MatchProblemAlert action={null}` with the buttons under it. The deviation is justified at 360 px. |
| M9 table chip | Closed | Uses `tableDisplayName` and shows a filter count. |

## 1. C1 on every path
- **Prev/next in the drawer:** `MatchScoreDrawer` renders `<MatchDrawerBody key={match.id}>`. With no `placeholderData`, the query key change unmounts the old body and mounts a new one. Focus is therefore decided again for each match from its own status: SCHEDULED to LIVE focuses, LIVE to SCHEDULED does not.
  - If the next match comes from a stale cache entry (cached as SCHEDULED, now LIVE), the drawer simply does not focus. Nothing jumps later.
- **Remote start, first own save, "Bắt đầu", "Hủy bắt đầu":** the same body and the same `GameScoreInputs` instance stay mounted. Only the prop changes, and the ref ignores it. No focus move.
- **Reload / deep link:** a fresh mount reads the server status, which is the intended behaviour.
- **Restore of a stored draft:** done silently via `onRestore`/`setDraft`, with no prompt. It replaces values but never moves focus.
- **Reopen of an official match:** `GameScoreInputs` mounts fresh (the official branch did not render it), so a LIVE reopen focuses game 1. This is acceptable.
- **Remaining effects in `results/`** (auto-save, draft-state, stored-draft, phone-rows picks, drawer dirty): none moves focus or is keyed on status. The draft-state effect only reseeds a *clean* draft.

## 2. Paste
- `splitPastedScore` matches only `^\d{1,3} sep \d{1,3}$`. Negative numbers, 4+ digits and extra text fall through to the normal path (`digitsOnly`, at most 3 digits). Oversize values such as 999 are capped by the regex and flagged by validation on touch.
- A matching paste always overwrites **both sides of the same game** (by design: "fills the whole game"). It never touches another game.
- **Phone:** focus moves to the next game. The source cell's blur goes through the committed props (paste is a discrete event, so it is flushed before the `setTimeout(0)`). The result is `onGameDone` followed by an auto-save, the same as typing. When the pasted game decides the match, the next cell is locked, nothing moves, and confirm carries the game.
- **Desktop:** no advance. The save happens on leaving the game (Tab/click), as for typing.

## 3. beforeunload / localStorage / pick reset
- The `beforeunload` listener is added once and removed on unmount. It reads `isDirty()` at unload time, so there is no prompt when the draft is clean.
- `dirty.current` is reset by the `[matchId]` cleanup when the match changes or the drawer closes.
- `written` and `picked` are per-instance and reset when the component remounts. No leaks.

## 4. Enter on the quick loser input
- `enterGame` submits only when `analysis.outcome.valid`.
- At 2–1 in a best-of-5 the result is not valid, so Enter moves focus to the next game's winner control. That blur triggers `leaveGame(index, true)`, which auto-saves.
- When the result is valid, Enter only opens the "Xác nhận kết quả?" prompt; a second tap is still needed. `saving()` and the `busyRef` checks still apply. Enter cannot confirm a match prematurely.

## 5. P11 guarantees
`score-drawer-hardening` is all green. Confirm still captures `detail.version` and `analysis.entered` at the moment it is clicked. The no-false-self-conflict test (auto-advance save followed by a newer copy) is green at 360 and 390 px.

## New findings

**N1 (Medium-low). The quick-mode loser input does not handle paste, so "11-5" pasted into it saves a valid wrong score: 117–115.** (`game-score-phone-rows.tsx:331`)
- The input has its own `onChange` and not `cell()`'s `onPaste`. The chain is `digitsOnly("11-5")` = `"115"`, then `quickGame(winner, 115)`, giving 117–115.
- `checkGame` accepts that as a deuce, and it is auto-saved when focus leaves the game. The only visible sign is the "Ván 1: 117–115" label.
- The same thing happens on Android when "pasting" through Gboard's clipboard chip. That commits text as an input event, not a `paste` event, so full mode gets `"115"` too. In full mode it is caught by validation (the other side is empty or invalid); in quick mode it is not.
- Fix: in both `onChange` handlers, try `splitPastedScore(event.target.value)` before `digitsOnly`, and apply it as the whole game. This covers the paste event, IME commits and quick mode in one place. For quick mode, the alternative is to ignore input longer than 2 digits.

**N2 (Low). A WALKOVER/RETIRED official conflict seen by someone with amend permission gets no guidance.** The only button is "Giữ bản đã lưu". The "Báo quản trị viên mở lại" line is shown only when `!canAmend`. Suggest a hint "Mở lại trận để sửa" when `canAmend && resultType !== 'NORMAL'`.

**N3 (Low). `phone-score-entry.browser.mjs` is 372 lines.** It is a test file, and the existing suites set the same pattern (hardening is 273 lines). It could be split by concern (typing/quick vs conflict/back guard vs filters) if the 200-line rule is applied to tests.

## Not re-checked (out of scope)
API officialBy (only 7 lines changed since the first review), M4 (officialBy after an amend), M10 (`scheduling.service` officialBy null).

## Score
**8.5/10.** C1 is properly fixed and covered by a red/green test at both widths. I1 and I2 are fixed and the minor items are addressed. N1 is the only new issue worth fixing before commit, and it is cheap.

## Unresolved questions
- Should focus go to game 1 after tapping "Bắt đầu" on a phone? Currently it does not, which is the safer choice.
