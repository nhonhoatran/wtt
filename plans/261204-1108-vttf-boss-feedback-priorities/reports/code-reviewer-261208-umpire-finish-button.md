# Code review: umpire finish button (v4/umpire-finish, a7872f1)

Verdict: READY. No blocking issues. Three low/medium follow-ups below.

## Scope
- `apps/admin/src/pages/results/use-match-finish.ts` (new), `match-finish-button.tsx`, `pages/umpire/umpire-finish-bar.tsx` (new), `umpire-scoring-page.tsx`, `umpire-scoring.module.css`
- Browser test + fake server, 3 docs. All code files <200 lines, kebab-case, commit has no AI refs.

## Checks run
- `pnpm --filter @kamito/admin lint typecheck test`: clean, 338/338 pass.
- `umpire-point-scoring.browser.mjs` + `score-drawer-hardening.browser.mjs`: 42/42 pass (360/390/1440px).

## Verified
- Desk button: the hook body moved word for word (same URL/method/body/timeout, success texts, invalidate keys). Popconfirm, `stopPropagation`, `disabled={busy || disabled}`, and the hook-before-early-return order are unchanged.
- Bar shows only when `server.status === 'LIVE' && server.canEnter && match.canEnter !== false`. `AdminLiveState.canEnter` is false once decided, so the bar hides when the decided banner shows. "Chốt kết quả" stays the only primary button, and the bar is the danger-outline style.
- After a finish, `matchDetailKey` is invalidated, `finishedAt` refetches, and the bar switches to "Hủy kết thúc" (the test covers this).
- Tab owner: the second tab gets the Result screen and never mounts the bar.
- The bar sits under the toolbar, so the +1 columns do not move (the test checks this). There is no horizontal overflow at 360px, the bar is 56px tall, and its accessible names are the button text.
- Disabled while `pending > 0 || sending`. An open Popconfirm closes on the outside press of a +1 tap, so an OK after a tap cannot go out with a tap still waiting.

## Server behaviour (race question)
- `MatchFinishService` locks the match, checks scope (UMPIRE gets `MATCH_NOT_ASSIGNED`), allows LIVE and non-voided only, is idempotent and does not change the version.
- Points posted after a finish are **accepted**. `live-point.service` → `applyProgressGames` → `finishedAtChange` (match-play-end.ts:9-13) keeps an existing `finishedAt`. It clears it only when a write turns a decided match back to undecided. So a finished match still takes taps, and the earlier stamp stays.

## Findings

### M1 (medium, product decision): taps after "Kết thúc trận" are accepted and the table stays shown as free
- Where: umpire-scoring-page.tsx:131 (+1 columns still enabled when `finishedAt` is set); match-play-end.ts:11 (keeps the stamp).
- Scenario: the umpire presses Kết thúc trận by mistake at 1-1 and keeps scoring. All taps save, but the forecast and public pages show the table as free (`schedule-forecast.ts:44`) until someone presses Hủy kết thúc. The deciding point does not restamp either, because `current !== null`.
- The guide does tell the umpire to press Hủy kết thúc if play goes on, so this is acceptable as designed. Possible fixes:
  - show a notice in the alert slot while `finishedAt` is set, or
  - have the live-point path clear a manual `finishedAt` on a POINT to an undecided match.

### L1 (low): `finishedAt` on the umpire page goes stale after desk changes or an undo
- Where: umpire-scoring-page.tsx:50. The detail query is only refetched by this bar's own mutation (and maybe on window focus). `AdminLiveState` has no `finishedAt`, and the 5s idle poll only refreshes live state.
- Scenarios:
  - The desk finishes the match, and the phone still shows "Kết thúc trận".
  - A manual finish is followed by the deciding tap (bar hides), then an undo. The server clears `finishedAt`, but the bar comes back as "Hủy kết thúc".
- Impact: small. Both routes are idempotent, so pressing the stale label gives the end state the umpire wanted and the refetch then corrects the label. Only the toast text can be wrong.
- Fix: add `finishedAt` to `AdminLiveState` and read it from `server`, or invalidate `matchDetailKey` when `server.decided`/`version` changes.

### L2 (low): bar stays enabled in the sticky stopped state
- Where: umpire-scoring-page.tsx:131.
- Scenario: the umpire is unassigned mid-match. `stop()` clears the queue (so `idle` is true), and the failed refresh leaves `server.canEnter` true. The bar stays enabled under the stopped notice, and pressing it gets a 403 toast.
- Fix: add `&& live.block !== 'stopped'` to the visibility condition.

### L3 (low): the hint for the disabled button is in `title` only
- That tooltip never appears on a phone. The status line and the guide explain the wait, so this is acceptable.

## Docs
- Trọng tài guide section 6 subsection and organizer guide: plain Vietnamese, accurate (only for your own match, blocked while points are waiting, does not confirm the result, auto-finish on the deciding game). No AI or dev jargon.
- Note (older text, not from this commit): the guide's screen table lists "Hàng nút" before "Hàng ván đã xong", but on screen the games strip is above the toolbar.
- match-results.md: dev doc, accurate.

**Status:** DONE
**Summary:** READY. The desk button is unchanged and the umpire bar is correct. Lint, typecheck, unit tests and both browser specs pass.
**Concerns:** M1 (finished match still takes taps) is a product decision. L1/L2 are optional polish.
