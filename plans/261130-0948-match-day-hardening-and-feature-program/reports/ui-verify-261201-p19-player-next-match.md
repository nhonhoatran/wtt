# UI verify — P19 player "Trận kế tiếp" + follow + followed chips (client)

Checker: separate subagent (not the author). Source: uncommitted worktree `F:/wtt-wt/p19`. Judged from code only — no screenshots, no servers.
Against: `ui-consistency-checklist-w3.md` §(C) + phase-19 Validation Session 2 marker (follow w/o login via localStorage; chips top of `/players`; empty section shown with EmptyState; **chips CSS extraction approved**).
Bound: the checklist's — player profile page for sections; client `src/` for classes/strings. Calibration (planted difference) is the dispatcher's step; not run here.

## Differences

```
components/players/followed-players.module.css:9-11  (follow button)  against .rankLink (players.module.css:22,40-41)
  focus ring        no :focus-visible rule -> browser default ring on the ink hero. The control beside it (.rankLink) and .back on
                    the same hero write `outline: 3px solid var(--color-live); outline-offset: 3px` (players.module.css:22); every
                    client control writes its own focus-visible (20+ files; global.css only covers `a` and .btn-*). MEDIUM
  pressed + hover   .follow[aria-pressed='true'] (same specificity, later) overrides .follow:hover -> no hover feedback once
                    following. No family precedent (0 aria-pressed in client). LOW

components/players/followed-players.module.css:1-3  (chip look)  against the approved decision
  extraction        Validation Session 2: "chips CSS extraction approved" (phase spec line 27: move .chips/.chip to a shared
                    module). Implemented instead as `composes: ... from '../events/sub-event-chips.module.css'` — the look is
                    reused (no copy; `composes` has 1 precedent, account.module.css:1-9) but the shared module was not made,
                    so a players file depends on an events module. Deviation from a decision -> either do the extraction or
                    get the lead to accept composes. MEDIUM (decision), no visual effect

components/players/followed-players-chips.tsx:16 + followed-players.module.css:6  (chips heading)
  h2 style          new hand-written h2 look (13px/700/uppercase/0.04em, margin 16 0 8). The same page already writes its
                    other small h2 with the global `result-count` class (players/page.tsx:51; rankings/[listCode]/page.tsx:65);
                    client h2s: section-title 15, styles.title (SectionHeading) 8, result-count 2, one-offs 1 each.
                    Two h2s on /players now look different. LOW-MEDIUM

components/players/player-upcoming-section.tsx:16-17 + followed-players.module.css:13-14  (upcoming list)
  reused class      checklist: `<p className={styles.cardEvent}>` exactly as player-results-list.tsx:19. Written as new
                    .upcoming/.upcomingEvent whose declarations repeat player-results.module.css:1-2 verbatim (.cards minus its
                    >=768px display:none). .cardEvent could be imported as-is; .cards cannot (hidden on desktop). Also the
                    upcoming-list styles live in a module named for following. LOW (DRY / naming)

components/players/followed-players.module.css:4-5  (chip link)
  hover             background var(--color-border) — client link hover is underline (players.module.css:5,7,14;
                    bracket-nav .groupsLink) ; the one other chip-link (bracket-nav.module.css:79-99) changes only on
                    aria-current. New hover idiom. LOW
  target            min-height 32px — on the 4 base; client links are 44px (21) or 24px inline (6); 32px only in footer (1).
                    On base and acceptable, noted only.

app/[locale]/players/[slug]/page.tsx:62  (AutoRefresh line)
  position          placed after bio, directly above "Trận kế tiếp". The other 3 placements sit right under the page head/tabs
                    (event-shell.tsx:29, matches/[matchNo]/page.tsx:79, venue-board.tsx:72). With a bio, the page's
                    "Cập nhật lúc" line lands mid-page though it refreshes the whole page. LOW (defensible: tied to the
                    time-relevant block)

i18n/vi.json:396  (copy)
  noUpcoming        "Chưa có trận đấu sắp diễn ra được công bố." — follows its siblings' "Chưa có … được công bố." (403-404),
                    but the project already says the same thing as "Không có trận nào sắp tới." (vi.json:279, matches.empty
                    .upcoming) and the checklist copy row C proposed "Chưa có trận sắp tới.". "sắp diễn ra" is a third name
                    beside "sắp tới"/"sắp đấu". LOW — a person picks
```

Matches the checklist (no report): section before results with `<section aria-labelledby="upcoming"><h2 id="upcoming" className="section-title">`; event link line + `MatchCard` with the reference's props; `EmptyState` + `players.profile.noUpcoming`; AutoRefresh only when LIVE or scheduled today in event tz with matchday period/label; matchday loader policy; follow `<button type="button" aria-pressed>` after `.rankLink` in `.heroSide`, `.rankLink` values otherwise identical (48px, 2px white, uppercase 14/700, 0.04em, hover 0.12) and hidden in print like `.rankLink`; storage wrapped in try/catch everywhere, SSR = unfollowed then corrected after mount; chips `<ul>` of `<Link>` at top of `/players`, null when empty; dictionaries en+vi, "VĐV" in the short label.

## True, but not this task's / settled
- Chip padding `3px 10px` is off the 4 base — copied from the reference `.chip` (sub-event-chips.module.css:11).
- `aria-pressed` + label that also flips ("Theo dõi"/"Đang theo dõi") double-signals state to screen readers; both were asked by the spec.
- Chips are client-only (localStorage decision): for a returning follower the chip block appears after hydration and pushes FilterForm down (layout shift). Settled by the "no login, localStorage" answer; worth knowing.
- Chip shows the name in the locale it was followed in (stored `name` is `pickLocalized`). Accepted risk in the spec.
- Checklist correction: "the client's one chip list (1 file)" — there is a second, `bracket-round-chips.tsx` + bracket-nav.module.css:70-99 (link chips, 56px, own focus-visible). Different role (round nav); the checklist's choice of sub-event-chips' look still stands.

## Not evaluated (needs rendering — the 390/1440 e2e screenshots)
- `.heroSide` at >=768px uses `justify-content: space-between` (players.module.css:48): with 3 children `.rankLink` may move from the bottom to the middle; size of the side column with 3 items vs the 208px portrait.
- Default browser focus ring visibility on the ink hero.
- Upcoming card grid widths at 1440 next to the results table; chips wrap at 390; layout shift size.
- MatchCard internals (reused unchanged, not reopened). tokens.css read via `packages/ui-tokens/src/tokens.ts` values; no external stylesheets beyond global.css + modules. Contrast pairs used are all family pairs except chip hover ink on #E5E5E5 (~17:1) and pressed ink on white.

## Cost
1 page set (profile + /players + hero) compared; ~22 project files opened; ~14 searches. Estimates.
