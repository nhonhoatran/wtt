# UI-consistency checklist — P01a: public match page, switches for the "Tóm tắt" line and the "Đường đến trận này" block

Snapshot read 2026-12-04 at `3ef3f2b` (worktree `v1/p01a`). If this file and the code disagree, the code wins.
Scope: client `apps/client`, match page `app/[locale]/events/[slug]/matches/[matchNo]/page.tsx`. Theme = `@kamito/ui-tokens` + `app/[locale]/global.css`, CSS-module px literals on a base of 4. No dark mode.
Reference (level 7): the page's own state with both switches on (the pre-change page) and the state of an unplayed or group match, where `MatchSummary` and `MatchPath` already render nothing.

## What the main column is made of
- `.main` (`match-detail.module.css:21`) has `min-width: 0` only. No gap, no flex: all vertical rhythm is the margins of its children.
- Children in order: `h2.section-title` + score table (or tie rubbers/line-ups) → `MatchSummary` (`p.summary`, `margin: 16px 0 0`, 14px/20px padding, bordered card) → `MatchPath` (`section` with `h2.section-title`, margin `32px 0 12px`, then a 2-column card grid, gap 16).
- `.layout` (grid, gap 24 / 40 from 1024px, `margin-top: 8px`) places `.main` beside `MatchSidebar`.
- Other conditional blocks in the same column render `null` or are skipped by `&&` with no wrapper: `m.games.length > 0 &&`, `m.tie.lineups &&`, `MatchSummary` itself returns null for open or voided matches, `MatchPath` returns null when no earlier match is known. No placeholder, no empty heading.

## Must look identical when a block is hidden
- [ ] **Summary hidden (default).** Nothing between the score table and the path block (or the column end) but the path heading's own `32px` top margin. No empty `p`, no 16px gap left by `.summary` margin, no stray border line. Same as an unplayed match today.
- [ ] **Path hidden.** No `h2` "Đường đến trận này", no `section#match-path` in the DOM (not `display:none`, not a heading with an empty grid). The column ends after the summary or the score table, as it does for a group match.
- [ ] **Both hidden.** Column ends after the score table (or tie rubbers/line-ups); the sidebar still starts at the same top as before; no extra bottom space before the footer.
- [ ] **Summary shown again** (switch on): the line looks exactly as before the change: bordered card, `Tóm tắt:` uppercase label, 16px above it, same text.
- [ ] **Path shown** (default): unchanged cards, titles, links, 2 columns from 640px, 1 column below.
- [ ] Section headings keep one style: only `h2.section-title` (16px / 700, margin `32px 0 12px`); nothing new added for the gated blocks.
- [ ] No change to the sidebar, scoreboard, meta row, crumbs, `StatusPill`, `AutoRefresh`.
- [ ] No new copy. vi and en dictionaries are untouched (admin label text lives in `@kamito/shared` and is Vietnamese like its neighbours on `/settings`).

## Cases to look at (vi + en, desktop 1280 + mobile 390)
| Case | Expect |
|---|---|
| Played KO match, default | score table, then "Đường đến trận này"; no "Tóm tắt" |
| Played KO match, summary on | score table, summary card, path |
| Played KO match, path off | score table only (summary per switch) |
| Both off | score table only |
| Team tie (`m.tie`) | rubbers table + line-ups, then path per switch; no summary by default |
| Group match | no path today (no `rounds`); no summary by default; column ends after the score table |
| Unplayed / live match | no score table, no summary, path per switch; no empty gap above the sidebar |

## Admin `/settings` (group "Hiển thị")
- [ ] Both new rows use the existing boolean editor (switch + label + description), in the same list as `public.matchRelatedLimit`; labels in Vietnamese with the same quote style as neighbours.
- [ ] Reset (DELETE) returns to defaults: summary off, path on.

## Searches
- **T1** `<MatchSummary|<MatchPath` (client src) → only `page.tsx` renders them; the components stay untouched.
- **T2** `rankingExpiringSoonDays` (repo) → no other constructor of `PublicSiteDisplay` than `PublicSiteQuery.config()`.
- **T3** `kind: 'boolean'` (shared) → 2 existing settings (player, ranking) use the same editor.
