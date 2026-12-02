# P27e code review: public best-placed table and the third-place match in the bracket

Saved by the lead from the reviewer's hand-back. Worktree F:\wtt-wt\p27e (apps/client only).

**Verdict: merge after I1 (layout decision), I2 and I3.**
- Contracts, privacy, caching (`?? null`), i18n parity and CSP (`style-src 'unsafe-inline'`) are all fine.
- The final stays the final everywhere.
- Checks: typecheck and lint clean; unit 371; test:print 9; knockout-formats e2e passes on desktop and mobile.

## Important
- **I1: on large draws the 3P sits far below the final.**
  - Gap: about 740px on a 16-draw, about 3100px on a 64-draw, because the 3P takes grid row 2 under the whole bracket height.
  - Lead decision, option (b): position the 3P absolutely inside the final's `.pair`, just under the final, with bottom padding on `.rounds`. Add a 16-draw screenshot or geometry check.
- **I2: a stray connector stub hangs off the final on print sheets**, and on screen in a section with a 3P but no champion.
  - Cause: `.round:not(:last-child)`.
  - Fix: use `.round:has(~ .round)`.
- **I3: the offline print test never loads the 3P CSS module**, so it measures a layout that never ships. Add the module.

## Minor
- **M1:** once both SF losers are seated, the 3P match page shows no path, because the source is cleared on fill. Lead decision: accept; "Thua trận #n" shows via the scoreboard and bracket placeholders.
- **M2:** print on narrow paper hides the 3P. Fix: `@media print { .third { display: flex } }`.
- **M3:** on phones the selected 3P keeps an extra top margin. Reset it.
- **M4:** `defaultRound` ignores an open 3P on phones. Noted.
- **M5:** the e2e should assert both losers' names in the 3P and open the 3P match page.
- **M6:** en "{n} advance" reads oddly. Use "{n} qualifying spots".
- **M7:** missing spaces in JSX.
- **M8:** `.note` duplicates `.legend`.
- **M9:** the byLot note shows on any lot tie, per Q5 A. Noted.
