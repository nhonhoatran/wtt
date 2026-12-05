# UI verify — phase 40d public (client) pages

Checker: separate agent (did not write the pages). Code-level only, nothing rendered.
Tree checked: `F:/wtt-wt/cal-p40-public-aGPz` at `b010f64 wip`, working tree clean, compared with `main` (`git diff main -- apps/client/src`).
Checklist: `ui-consistency-checklist-p40d.md` (bound: the 2 section components in `apps/client/src/components`). Request: a refactor where the rendered output stays identical. So anything that differs from `main` counts as a deviation.

## Differences

`apps/client/src/components/matches/now-and-next-matches.tsx`, the shared live-and-upcoming section. It affects home "matches now" and event overview "live matches".

| Region | What differs | What `main` and the family do |
|---|---|---|
| heading row: component | It writes `<h2 id={headingId} className="section-title">{title}</h2>` by hand. `SectionHeading` is imported (line 4) but never used. | On `main`, both old components render `<SectionHeading id title link>`. So do the other sections on both pages: home `home-events`, `home-videos`, `home-sponsors`, `home-news`; event overview `champions`, `event-news`, `event-videos`, `event-sub-events`. That is 8 of 8 sibling sections. |
| heading row: "see all" link | **The link is gone.** `link` is destructured from the props but never rendered. Both wrappers still pass it. Users lose "All matches" / "Tất cả trận" on home and "View all matches" / "Xem tất cả trận đấu" on event overview. | On `main`, both sections render the link to `/{locale}/events/{slug}/matches`. The checklist "heading row" line also requires it. |
| heading row: holder | The `div.head` flex row is gone (from `section-heading.module.css`: wrap, space-between, gap 8px 24px, margin 0 0 20px). The h2 is now a direct child of `section`. | `main` renders `div._head > div > h2._title` + `a._link`. |
| heading: type | The global `.section-title` applies: 16px, weight 700, margin 32px 0 12px, no uppercase, no 3px `--color-primary` accent bar. It is written by hand where the family uses the shared piece. The element (`h2`) and level are unchanged. | `SectionHeading` `.title`: 22px (28px from 768px up), weight 800, line-height 1.2, uppercase, padding-bottom 10px, accent bar. On both pages, every other section heading uses this. |
| spacing | The heading now has 32px above and 12px below. | The family has 0 above and 20px below (the `.head` margin). |

Your own markup test confirms these. The committed snapshot `apps/client/tests/unit/__snapshots__/now-and-next-matches.test.ts.snap` expects `<div class="_head_…"><div><h2 … class="_title_…">…</h2></div><a class="_link_…" …>` in all 4 cases (home and event × vi and en). The current component cannot produce that, so `now-and-next-matches.test.ts` should fail. I did not run it (see "Not checked").

Fix: render `<SectionHeading id={headingId} title={title} link={link} />` in place of the hand-written h2. That uses the import that is already there.

No other differences found:
- **Section holder:** `className` is undefined on event, so it renders no attribute. Home gets `container`.
- **List classes:** event has the base class only. Home has the base class plus `matchGrid`, with a single space, as on `main`.
- **Rows:** `li key=matchNo` + `MatchCard` with the same props.
- **Order and limit:** live then upcoming, sliced to the same limit. On event, the limit still falls back to the default when home content fails.
- **Empty state:** both callers still guard `matches.length > 0`.
- **Failure handling:** `.catch(() => null)` on each list.
- **Wrappers:** they pass today's ids, copy keys and grid class.
- **Error and not-found boundaries:** the markup (`main#content` with the kiosk/container class, `h1`, `p`, button or Link) is unchanged. The `boundary-copy.ts` strings match `vi.json` and `en.json` lines 18–27 word for word. The locale fallback behaves the same, including an `undefined` param.

## True, but not this task's

- `ranking-stage-label.ts` (QF round number via `describeRoundCode`) and the `getSitemap` cache policy in `public-data.ts` are in the same diff but outside this UI scope. The checklist parks ranking label wording as an owner decision. I did not judge whether the labels' output is unchanged.
- The two boundaries read the copy in two ways: `boundaryCopyFor(locale)` in `error.tsx`, and `isLocale` + `boundaryCopy[locale]` in `not-found.tsx`. Users cannot see this, so it is a code-style note only.
- The spec's prop list does not include `className`. It was added for the home `container` class. It is harmless and keeps the markup.

## Checklist corrections

- "heading row — `SectionHeading` … used in 7 files": that is `main`'s count (6 files that use it + the definition). In this tree, 6 files mention it, but only 4 render it. `now-and-next-matches.tsx` imports it without rendering it.
- "rows — `MatchCard` used in 8 files": also `main`'s count. After the merge it is 7 files (the two wrappers become one shared component). This is expected and not a deviation.
- The "heading row" line ticks `h2` as the whole check. It should also record the shared piece's class and link, because that is the region that drifted.

## Not checked

- **Tests, lint and tsc were not run.** The worktree has no `node_modules`, and `npx vitest` failed to resolve `vitest/config`. I did not install anything, and the tree is still clean. Because of that, three things are unconfirmed: whether the snapshot test fails, and whether ESLint or tsc flag the unused `SectionHeading` import and the unused `link` binding. The base tsconfig has no `noUnusedLocals`. I did not read `@kamito/config/eslint`.
- **What only rendering shows:** how the heading row wraps at narrow widths, the home grid layout and card sizes, and the visual weight of the hand-written heading next to its sibling sections.
- **Contrast:** I could not resolve the colours of `.section-title`, `.title` and `.link`, because the `--color-*` tokens were not opened. The accent bar (`--color-primary`) is gone. Its contrast is unevaluated.
- **Stylesheets:** I did not open `match-card.module.css` or the theme files. They did not change in this diff.
- **Spec step 5 (client chunk sizes, bundle evidence):** not checked. It is not UI.
- **Calibration** (proving the check on a planted copy) is the dispatcher's job. I did not run one.

## Whole set

This kind has 2 sections. Neither matches `main`, because both get the heading difference from the single shared component. The 2 boundary pages match. Nothing is parked.

## Cost

- **Pages compared:** 4, the 2 sections and the 2 boundaries. Their 2 callers were read in the diff.
- **Project files opened:** about 20. They include the checklist, the 11-file diff, `section-heading.tsx`, `section-heading.module.css`, part of `global.css`, the tsconfigs, `locales.ts`, the vi/en JSON excerpts, `error.tsx`, `not-found.tsx` and the snapshot.
- **Searches run:** about 10. These numbers are estimates.

**Status:** DONE_WITH_CONCERNS
**Summary:** The shared `NowAndNextMatches` drops `SectionHeading`: the "see all" link is gone and the heading now uses `.section-title` styling, on both home and event overview. That breaks the identical-output requirement and the committed snapshot. The boundaries, loader, wrappers, list, rows and empty/failure behaviour match `main`.

## Real branch (w8/p40d, `F:/wtt-wt/p40d` @ `e9002b3`)

The coordinator says the hand-written `h2` above was planted in the copy for calibration. This section checks the real branch, read-only, and covers only `now-and-next-matches.tsx`, as briefed.

- `now-and-next-matches.tsx:26` renders `<SectionHeading id={headingId} title={title} link={link} />`. The section has the same wrapper, heading row, "see all" link, type and spacing as `main`'s two old components, and as the committed snapshot. **The Differences table above does not apply to the real branch: nothing differs in this file.** All other props match `main`: `className`, `listClassName`, the list classes, and the `li` + `MatchCard` rows.
- `git diff main --stat -- apps/client/src` lists the same 11 files with the same line counts as the copy. The other 10 files were not read again on this branch.

Checklist corrections on the real branch:
- The `SectionHeading` count is still `main`'s figure. On this branch 5 files render it and 6 mention it with the definition. `main` has 7 because the two old components each used it.
- `MatchCard` is in 7 files, down from 8, as expected after the merge.
- The heading line should still record the shared heading's class and link, not only `h2`. It is a sharper check, not an error.

Not checked on the real branch: tests, lint and tsc were not run, and nothing was rendered. The rest of "Not checked" above still applies.

**Status:** DONE
**Summary:** On the real branch the shared section renders `SectionHeading` with its link, so the section matches `main`. Only the count corrections to the checklist remain.
