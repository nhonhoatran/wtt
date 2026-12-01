# UI verify — P18 public auto-refresh + venue TV board (client)

Checker: separate agent (not the author). Against `ui-consistency-checklist-w3.md` §(B) (B1 lines 30-36, B2 lines 38-46) + phase-18 Validation Session 2 marker (board public + cached, one grid of all tables, clock + "Sau N trận" while ONGOING, chrome hidden via `body:has([data-kiosk])`, period = matchday TTL). Code = uncommitted worktree `F:\wtt-wt\p18` (git diff + untracked). Bound = `apps/client/src` as the checklist names. Calibration (planted difference) is the dispatcher's step; not run here.

## Differences

```
apps/client/src/app/[locale]/global.css:128-132  kiosk rule  against the "no site chrome" holder (Q2/VS2)
  results strip       not hidden — SiteHeader renders <ResultsStrip> as a body-level <section> after <header>
                      (site-header.tsx:43, results-strip.tsx:15); the rule hides only body > a / header / footer.
                      With setting header.resultsStrip.enabled = true (default false, tournament-settings.ts:63-69;
                      the strip lists LIVE matches of today's events) the navy strip shows above the TV board.
                      Screenshots were taken with the strip off, so they don't show it.     MEDIUM (config-dependent)

apps/client/src/components/schedule/venue-board.tsx  against B2 (reference SessionTableSchedule)
  :29 + :38 LIVE row  the row label "ĐANG ĐẤU" (board.now) and LiveBadge "Đang đấu" (match.status.LIVE) say the same word
                      twice in one row (en: "NOW PLAYING" + "Live"). Visible in all 3 screenshots. The reference
                      writes one live marker per match (session-table-schedule.tsx:68).                         LOW-MEDIUM
  :24-49 match row    no match number / sub-event / stage. The reference writes "Trận #N" + sub-event + stage per match
                      (session-table-schedule.tsx:57-59). The checklist's "not copied" list (line 46) leaves out only the print
                      button, the print rows and the 4-column table. With placeholders ("Chờ xác định / Chờ xác định")
                      the rows differ only by time (screenshots).                                                  MEDIUM
  :65 empty board     EmptyState on navy: .empty is color var(--color-text-muted) #404040 (empty-state.module.css:4)
                      on --color-data #0F285D = about 1.4:1. Every other EmptyState (27 uses) sits on white. The axe e2e check
                      covers only a populated board, so it never renders this state.                          MEDIUM (a11y)

apps/client/src/components/schedule/venue-board.module.css  against B2 surface/values
  :20 .lane           background var(--color-data-deep) = the same as LiveBadge deep's background (live-badge.module.css:8),
                      so the live pill has no visible shape. It reads as bare yellow text (screenshots). The checklist
                      surface is --color-data with LiveBadge deep on it (the deep pill then shows); `deep` had 0 consumers
                      before this.                                                                                 LOW
  :23 .row border     rgb(255 255 255 / 0.24) is a new alpha. The family writes 0.2 for dividers on navy
                      (event-hero-actions.module.css:7, home-top-rankings.module.css:63).                          LOW
  :34 @media (max-width: 767px)
                      desktop-first override. The client writes mobile-first `min-width: 768px` (14 rules); `max-width: 767px` appears
                      only here (1).                                                                                     LOW
  :17,:40 .refresh    font-size 16px / 20px literals. Every other board size goes through the named --board-* custom properties
                      (checklist B2 type line).                                                                     LOW

apps/client/src/i18n/en.json  board.afterMatches "After {n} matches"
                      renders "After 1 matches" (TV screenshot). The project has no plural mechanism ("{n} results" etc.), so this is
                      new copy hitting an existing gap.                                                            LOW
```

## Matches the checklist (no report beyond this line)
B1: `components/common/auto-refresh.tsx`; under the tab PillNav in EventShell (all 6 tabs) and after the h1 on match detail; `<p role="status">` + shared `.result-count`; `formatClock` HH:mm in the event timezone; `common.updatedAt` vi/en phrased like `rankings.updated`; visibility pause, refresh on return, jitter, back-off. B2: `<main id="content" data-kiosk>`, h1 event → h2 per table `<section aria-labelledby>`, `tableName`, `SidePlayers`, `sideSourceLabel`, `formatMatchTime` + "Sau {n} trận" only while ONGOING, `EmptyState t.schedule.empty`, navy theme tokens, `--color-live` only on navy, type as named custom properties on the 4 base (40/32/28/20, 56/44/40/28, 28/24/20/16), spacing all on base 4, letter-spacing 0.04em (the majority, 27), noindex via `noindexPageMetadata` (4 other pages), one auto-fit grid (VS2).

## Corrections to the checklist (not deviations)
- B1 print line (checklist :35) asks to hide the line in global.css's print block. The page hides it in its own module (`auto-refresh.module.css:1-3`). That is the family's majority way: 11 CSS modules have their own `@media print`, and event-registration-cta.module.css:4-6 has the same shape.
- B2 surface (:40) cites `.board`/`.strip` on `--color-data`. The page uses `--color-data` for the board and `--color-data-deep` for lanes. The difference is the LiveBadge item above, not the surface.

## True, but not this task's / on purpose
- `auto-refresh.tsx:69` uses `label.replace('{time}', …)`, not the shared `format()`. The difference is on purpose: `format` lives in `i18n/get-dictionary.ts`, which imports both JSON dictionaries, and importing it into a `'use client'` island would bundle them. Moving `format` to its own module would let the island share it.
- Match page refresh rule `m.status !== 'OFFICIAL'` (match page :78) is what phase-18 asked for. It contradicts the same phase's success criterion "A completed or upcoming event renders exactly as before (no island)": a SCHEDULED match of an UPCOMING event (or a leftover SCHEDULED match of a COMPLETED one) shows "Cập nhật lúc" and refreshes every TTL. Lead to decide.
- `role="status"` (checklist-chosen) makes screen readers announce the line once a minute while a tab is open. That is how the checklist wanted it; noted for the a11y pass.
- `board.title` "Bảng thi đấu": "bảng" also means group ("vòng bảng") in the client. The phase spec named it.
- Global print rule `header { display:none !important }` (global.css:156) would also hide the board's in-main `<header>` in print. The board isn't meant to be printed.

## Not evaluated
- Event pages and the match page with the status line were not rendered (no screenshot): actual spacing under PillNav and above MatchScoreboard, wrapping at 390px, and the line's look on the full EventHero overview.
- The board with the results strip on; the board with > 4 tables (grid density, scroll on a 1080p TV); a lane with long doubles names at 1920; the empty-board state. None were rendered.
- Runtime behaviour: refresh timing, back-off on 429/stale renderedAt, scroll kept after refresh. These were read from code only; the e2e reports were not opened.
- `body:has()` on actual venue TV browsers.
- Focus order is trivial on the board (no interactive elements, skip link hidden). Lighthouse a11y ≥95 was not run.

## Cost
3 pages/holders compared (EventShell placement, match detail, board route). About 22 project files opened (some partly), about 18 searches, 3 screenshots viewed, 1 skill file. Numbers are estimates.

**Status:** DONE_WITH_CONCERNS
**Summary:** 4 medium/low-medium differences (results strip not hidden by the kiosk rule; "Đang đấu" said twice on the LIVE row; board rows lack the match number/sub-event the reference shows; EmptyState muted text on navy ≈1.4:1) and 5 low ones (deep badge invisible on the data-deep lane, 0.24 alpha, max-width breakpoint, .refresh literal sizes, "After 1 matches").
**Concerns/Blockers:** The match-page rule (`status !== 'OFFICIAL'`) conflicts with the phase's own success criterion for UPCOMING/COMPLETED events. Event-page and match-page status lines were not rendered.
