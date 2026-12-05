# UI verify - V2 public (client) pages - phase 02d

Checker: separate agent (not the author). Copy checked: `F:/wtt-wt/cal-v2-public-6u4C` at HEAD `e6d3acd` (branch v2/02d), diff vs `main`. Code only, nothing rendered.
Checklist: `plans/261204-1108-vttf-boss-feedback-priorities/ui-consistency-checklist-p02d.md` section 3 (sections 1-2 are admin, not this kind). Spec: phase-02d step 5c.
Bound: the checklist's family (group-standings.tsx, best-placed-standings.tsx, shared standings-row-cells.tsx); colours, badges and type counted over `apps/client/src/**/*.css`.

## Differences

```
apps/client/src/components/groups (group standings + best-placed, shared rank cell) against the client standings family
  lot mark colour      group-standings.module.css:87 `color: #888` - a literal. Every other grey text on a light surface in client CSS
                       goes through the theme (72 rules var(--color-text-muted), 8 var(--color-text-subtle)); the only other 6 literal
                       colours are white-alpha on dark surfaces. The neighbour in the same cell family, `.seed`, uses var(--color-text-muted).
                       The checklist line itself says "muted".
  lot mark contrast    #888 on the card surface #FFFFFF = 3.54:1 - a pair the family does not use (text-muted #404040 = 10.4:1,
                       text-subtle #737373 = 4.74:1). Checklist names no threshold; the project's QA runs axe (docs/public-site.md),
                       whose contrast rule is 4.5:1 at 11px - this pair would sit below it. Only scheme: light (no dark scheme in client).
  lot mark element     spec 5c asks for a "badge" in the rank cell; the page writes plain grey text (no box). The family's small badges
                       inside client tables are tinted boxes: `.seed` (same file: surface-muted bg, radius-button, padding 0 4px, 11px/600)
                       and `.tableTag` (match-table.module.css: surface-muted bg, radius-button, padding 0 6px). Admin's counterpart is a Tag.
                       Deviation against the request (level 1); the checklist line chose "small muted text" without recording it as agreed.
  best-placed, provisional
                       the mark now also shows in the best-placed table while it is provisional: best-placed-standings.tsx:41 passes
                       `{ ...row, qualified: final && row.qualified }` but not byLot, and public-groups.query.ts:110 sends byLot whatever
                       `final` is. The same table masks qualified and prints its lot note (bp.byLot) only when final; admin
                       best-placed-card.tsx:21 masks `byLot: false` while provisional. So a provisional public row can read "Bốc thăm"
                       with no note, where admin shows nothing.
  rank cell text       standings-row-cells.tsx:68-69 - no space between the rank and the mark, so the cell's text is "1Bốc thăm" /
                       "1By lot" for readers and copy (the 6px margin is visual only). The two other adjacent spans in these cells write
                       an explicit space: " ({t.qualified})" (line 70) and "{t.seed} " (line 73).
  words                one fact, two sentences on the same groups page: group note t.lotNote "Có thứ hạng xếp bằng bốc thăm tự động." /
                       "Some places were decided by an automatic draw of lots." vs the existing best-placed note t.bestPlaced.byLot
                       "Bằng chỉ số, xếp bằng bốc thăm." / "Equal on every figure, ranked by lot." (en also names it two ways: "by lot" /
                       "draw of lots"). The project string already says the group case. Count alone, 1 existing string; the vi lotNote does
                       match admin's tooltip "Xếp bằng bốc thăm tự động", and the keys are 02a's - settle with 02a's owner.
```

Matches (not detailed): note element and class (`<p className={pageStyles.note}>` under the card in the group's section, gap from `.group`), no literals in TSX, 11px and 6px on values the family writes, shared StandingsRowCells reused, row type optional `byLot`.

## True, but not this task's

- none found in this region.

## Checklist corrections (not page deviations)

- §3 "strings - vi and en keys come from phase 02a (not edited here)": this branch edits them (commit 7d18365 adds `groups.lotMark` / `groups.lotNote`, text identical to v2/02a). Spec lists `apps/client/src/i18n/*` as must-not-touch (02a owns) - a merge-order note for the dispatcher.
- §3 "2 of 2 existing notes use the dictionary": best-placed has 3 note strings (provisional, mixedSizes, byLot) in 2 `<p>` sites, plus the page legend - all dictionary; conclusion holds, count is 3 of 3.
- §3 mark line: departs from spec's "badge" without marking it agreed (see element above).
- §3 "the mark goes in its rank cell, so both tables get it": omits that best-placed rows carry byLot while provisional; the "not copied" line covers the note only, not the mark.

## Not checked

- Rendering only: rank column width once "Bốc thăm" sits in it, desktop and ≤640px (no `white-space: nowrap`, rank `th` has no width - the mark may wrap under the number); how the qualified inset bar looks beside the wider cell; overflow inside ScrollRegion.
- `@kamito/ui-tokens/tokens.css` (dist) not opened: token values read from `packages/ui-tokens/src/tokens.ts` via `build-css-variables.ts` naming. `scroll-region.module.css` not opened (untouched classes). `visually-hidden` is the pre-existing global class.
- Focus/keyboard: nothing interactive added, nothing to check. Screen-reader reading order judged from source only.
- Not of the kind: `apps/client/tests/unit/group-standings-lot.test.ts` (test). Admin regions §1-§2 belong to the admin checker.
- Whole-set comparison of all public pages of V2: not yet - waits for 02a/02b pages.

## Cost

1 set compared (3 component files + 2 dictionaries, group and best-placed tables). About 22 project files opened, about 17 searches (estimate; counts not kept exactly). Single checker so far.

**Status:** DONE_WITH_CONCERNS
**Summary:** 6 differences in the public lot mark: literal `#888` (3.54:1) instead of the muted token, plain text where the spec asks for a badge, mark leaking into the provisional best-placed table, no space between rank and mark in the text, and a second wording for the lot note beside the existing best-placed one; 4 checklist corrections.

## Re-check - real branch v2/02d (F:/wtt-wt/v2-02d, HEAD dcd3a94; fixes 8ac0af2 client, dcd3a94 checklist)

Same checker, same bound (group-standings / best-placed / shared standings-row-cells, client CSS for counts). Code only.

Settled since the first pass, no longer differences: colour and contrast (`.lotMark` now uses the theme tokens; text-muted on surface-muted is the `.seed` pair the family already uses); badge (`.lotMark` repeats `.seed`'s declarations: surface-muted, radius-button, padding 0 4px, 11px/600); best-placed provisional (`byLot: final && row.byLot`, like `qualified` and like admin best-placed-card.tsx:21); text content ("1 Bốc thăm", a real `{' '}`); checklist §3 lines now match the code.

### Differences

```
apps/client/src/components/groups against the client standings family
  gap rank -> mark   standings-row-cells.tsx:69 adds a real space AND group-standings.module.css keeps `margin-left: 6px` on .lotMark,
                     so the visual gap is one space plus 6px. The family's gap between a badge and its neighbour is the 6px margin
                     alone (`.seed` margin-right 6px, no space in the text before SidePlayers). Either the space or the margin gives
                     the gap; both together make this one wider than the seed's. Minor; exact width only shows when rendered.
```

### True, but not this task's / settled by decision

- The two lot notes keep separate wording (group "Có thứ hạng xếp bằng bốc thăm tự động." vs best-placed "Bằng chỉ số, xếp bằng bốc thăm.") - coordinator's decision: they describe two different tables. Recorded in checklist §3. Not reported.
- `.lotMark` repeats `.seed`'s six declarations instead of `composes: seed`. Not a difference: `composes` is used in 3 of 62 client CSS modules, so the project has no convention there.

### Not checked

- Rendering only: the rank column's width with the badge, at desktop and <=640px; whether the line now wraps at the new space and puts the badge under the number (the space is a break opportunity; the cell has no nowrap); the badge beside the qualified row's inset bar.
- Built `tokens.css` not opened (values from tokens.ts). `scroll-region.module.css` not opened (untouched).
- Not of the kind: `apps/client/tests/unit/group-standings-lot.test.ts`, `apps/api/.../public-groups.query.ts`, `packages/shared/.../public-competition-contract.ts`.
- Whole-set comparison: waits for 02a/02b public pages.

### Cost

Re-check: 1 set (3 component files, 2 dictionaries), about 6 files opened, 4 searches. Running total for this checker: 2 checks, about 28 files opened, about 21 searches (estimates).

**Status:** DONE
**Summary:** The 02d public fixes hold: the lot mark is a token-only badge like `.seed`, has a real space, and is masked in the provisional best-placed table; the checklist matches the code. One minor difference remains: the space plus the 6px margin make the rank-to-mark gap wider than the seed's 6px.

Re-check 2 (commit 0cf1295): `.lotMark` no longer has a side margin and the real space stays, so the doubled gap is gone and the 02d public differences are closed. The checklist mark line matches the code. Not evaluated without rendering: one space is about 3-4px at 14px, a little narrower than the seed's 6px margin. Cost: 1 file opened, 2 searches.

## Phase 02a - public player profile (F:/wtt-wt/v2-02a, branch v2/02a, client commit 085e445)

Same checker. Code only. Pages: `app/[locale]/players/[slug]/page.tsx` (new section mounted), `components/players/player-hero.tsx` (unit line), new `components/players/player-unit-history.tsx`, `.unitHistory` rules in `player-results.module.css`, vi/en keys.

**No public checklist.** `ui-consistency-checklist-p02a.md` has three admin sections (A catalog, B unit modal/section, C entry cell) and nothing for the client. Every region below was re-derived from the code, in the bound of the profile page's own sections (upcoming, results, current ranks, events, bio; hero) and, for counts, `apps/client/src/components`. No checklist anyone agreed to stands behind this comparison.

### Differences

```
apps/client/src/components/players/player-unit-history.tsx against the player-profile sections
  date format        line 8 formats "MM/YYYY" by slicing the string inside the component, no locale. Every other date on the
                     page goes through lib/format-date-time.ts with the locale (formatFullDate in current ranks, formatDateRange
                     in events); 32 client files import those helpers and no other component slices a date by hand. The value
                     matches the spec ("MM/YYYY – nay"); where it is written does not - a month/year helper in format-date-time
                     is the family's place for it.
  list item box      `.unitHistory li` is a bordered surface box with no radius. The other bordered list item on this page,
                     `.currentRanks li` (players.module.css:61), uses border-radius var(--radius-card), as 19 client CSS modules do.
                     Its padding (8px 12px) is on the 4px base and new here; the neighbour pads 20px.
  unit name          plain 400 text. The name position in the two neighbouring lists stands out: events table `.eventName`
                     700, current ranks a `text-link`. 2 of 2, a count only (no unit page to link to).
  empty              returns null, so heading and section vanish with no history. The 4 other data sections of the page keep
                     their heading and show EmptyState (upcoming, results, current ranks, events). The spec says "without units
                     nothing changes", which this honours - against a request, so not a deviation; reported, left.
apps/client/src/components/players/player-hero.tsx
  unit line          line 31: with a unit, the line carries a hidden "Đơn vị: " label; with only a club, the same line has no
                     label. One position, two writings for screen readers. Minor.
```

Matches (not detailed): section element + `h2.section-title` + `aria-labelledby` like 4 of 4 siblings; `.date` class reused (text-muted on surface, the events table's pair); localized names through `pickLocalized`; all words from the dictionary; hero reuses `.club` (print rule covers it); `t.present` lower-case after an en dash, as `formatDateRange` writes its dash.

### True, but not this task's

- `groups.lotMark` / `groups.lotNote` in this branch are identical to v2/02d's (checked in the earlier pass); wording settled by the coordinator.
- The new CSS sits in `player-results.module.css` while the page's other list (`.currentRanks`) lives in `players.module.css` - file placement, not something the user sees.

### Checklist corrections

- The p02a checklist has no public region; the client pages (hero unit line, unit history section) were built without one. Add a section D, or record that the public part was built against the spec alone.

### Not checked

- Rendering only: how the flex row wraps with a long unit name at 390px, where the date drops under the name; the hero line's length with a long unit name; section order and spacing within `.container` (gaps come from global `.section-title`, not opened).
- Global CSS `.section-title` and `.text-link` not opened (pre-existing, unchanged). Built `tokens.css` not opened.
- API ordering read once (`fromDate desc`), so the current stint is first; not counted against anything.
- Not of the kind: shared contract, API query/serializer, tests.
- Whole-set comparison of the V2 public pages: waits for 02b, as asked.

### Cost

02a: 1 page set (page.tsx, 2 components, 1 CSS module, 2 dictionaries), about 12 files opened, about 9 searches. Running total for this checker: 3 checks, about 40 files opened, about 30 searches (estimates).

**Status:** DONE_WITH_CONCERNS
**Summary:** 02a public profile: no public checklist exists (re-derived from code). Differences: hand-sliced month/year date instead of the locale date helpers, unit-history box without the card radius its neighbour uses, plain unit name where neighbours bold or link, inconsistent hidden label on the hero line; empty section hidden per spec (reported, not a deviation).

## Phase 02a re-check (F:/wtt-wt/v2-02a, fix 76d0cd6, checklist 7d4ae5e section D)

Same checker, same bound as the first 02a pass, now against checklist section D. Code only.

Closed: dates now go through the new `formatMonthYear` in `lib/format-date-time.ts`, with the locale and built from parts the way `formatShortDay` is (3 helpers there use `formatToParts`). History rows now use `var(--radius-card)` like `.currentRanks li`. The hero line writes unit and club the same way (`.club`, no hidden label). Missing `unit` / `unitHistory` default to none. Section D matches the code line by line.

### Differences

- none.

### Settled by decision (not reported as differences)

- Plain unit name with no link and no weight (D, "unit name"). Section hidden when the history is empty (D, "section"; the spec says nothing changes without units).

### Note, not user-visible

- `players.unit` ("Đơn vị" / "Unit") is no longer read by any client code now that the hidden label is gone. It is a spec-listed key, so keeping it is per spec; the user sees nothing either way.

### Not checked

- Rendering only: how a long unit name and the date wrap at 390px, how the 8px radius looks on 8px x 12px rows, and the hero line's length.
- `Intl` output of `formatMonthYear` per runtime: read from the code and its unit test (vi "03/2026", en "12/2026"), not run.
- Not of the kind: `tests/unit/format-month-year.test.ts`.
- Whole-set comparison: waits for 02b.

### Cost

Re-check: 1 page set, about 4 files opened, 2 searches. Running total for this checker: 5 checks, about 45 files opened, about 34 searches (estimates).

**Status:** DONE
**Summary:** The 02a public fixes hold and checklist D matches the code; no differences remain. The plain unit name and the hidden empty section stay by decision.
