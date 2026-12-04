# P01a report

Commit af69306 on v1/p01a (worktree F:/wtt-wt/v1-p01a), not pushed.
Added `public.match.showSummary` (default false) and `public.match.showPath` (default true), exposed as `display.showMatchSummary` and `display.showMatchPath`. The match page gates only the rendering.
Tests: shared 339 pass; API public-site e2e 9 pass; client unit 382 pass (needed test.env for Redis). Build, typecheck and lint are green.
The new shared and API tests failed before the change. Shared: 2 failed. API: 3 failed (whitelist, defaults, `.key` of undefined).
Playwright test added in event-pages.spec.ts, NOT run. Lead runs it after the gate.
Checklist: plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p01a.md. The verifying step (plan step 9) is left for the separate agent.
Page deviation: the main column has a tie branch, so the line numbers in the plan differ. Only the two gates changed.
