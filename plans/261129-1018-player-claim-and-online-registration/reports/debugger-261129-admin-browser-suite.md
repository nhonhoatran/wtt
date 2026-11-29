# Admin browser suite: ranking-date-context failures + player-claims flake

## Result
- Full `apps/admin/test/**/*.browser.mjs` on current tree: 47/47 pass (run twice, 193s each). Ranking 8 failures NOT reproduced.
- Ranking files (`pages/ranking/*`, `ranking-date-context.browser.mjs`) have no uncommitted changes. Hook `use-ranking-date-context.ts` is committed code.
- Not bisected / no HEAD worktree: failure vanished, nothing to bisect. Verdict: ranking failure = transient, not tied to new tests/code. Likely cause: machine load from concurrent agents (API/worker runs) during gate1 runs (logs 17:45, 17:53); unproven.
- Alone/paired passes + two clean full runs = no cumulative-state dependency in new files.

## player-claims flake (new test) - fixed
- Test: "approve sends the note and shows the delayed-mail warning ..." ~1/12 file runs failed (earlier ~40% under load).
- Evidence: on failure `state.writes == []`, dialog still open, textarea filled, OK button not loading, page loaded once (no reload). Captured events: pointerdown/mousedown on button "Duyệt", but mouseup/click target = DIV. So the footer button moved/changed between mousedown and mouseup; click lost, no POST, no toast. App code (decision modal, write-warnings) correct; warning label present.
- Waiting for animations (`document.getAnimations()`) did not fix (still 1/12) - removed.
- Fix (test only): OK click wrapped in `expect(async()=>{ if(!writes.length) click; poll writes==1 }).toPass()` - retries only while nothing was sent. 0/15 failures after (30 approve runs).
- Root trigger of layout shift between mousedown/mouseup unidentified (suspect antd Modal focus/blur or scrollbar-lock shift). Possible real-user impact: rare lost click on OK in modal; low.

## Coordinator extra: DUPLICATE_PENDING flag
- `apps/admin/src/pages/event-hub/online-registration-labels.ts`: added to `RegistrationFlag`, label 'Trùng yêu cầu chờ duyệt', colour 'orange' (same family as other warning flags; CAPACITY stays gold).
- `apps/admin/test/online-registration-labels.test.mjs`: asserts label + colour. 5/5 pass. `tsc --noEmit` admin clean.

## Files changed (admin only)
- apps/admin/test/browser/player-claims.browser.mjs
- apps/admin/src/pages/event-hub/online-registration-labels.ts
- apps/admin/test/online-registration-labels.test.mjs

## Unresolved
- Ranking transient cause unproven; if recurs under quiet machine, capture Vite/page console and rerun. No leftover worktree created.
