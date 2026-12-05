# UI-consistency checklist — P38d accent-insensitive team names and the entries roster line

Snapshot 2026-12-05 on `w8/p38d` (from `ce62637`). Client plus two boolean rows on the admin `/settings` page. Reference: [W7 checklist](ui-consistency-checklist-w7.md), [P38a checklist](ui-consistency-checklist-p38a.md). If this file and the code disagree, the code wins.
Levels: 1 as asked · 3 page named · 4 shared piece · 6 majority · 7 reference chosen.

## Surfaces and rules
1. **Public entries tab** `/[locale]/events/[slug]/players/[subEventCode]`, TEAM sub-event (level 4, shared `EntryTable`)
   - [ ] Roster line renders inside the same `<th scope="row" class=nameCol>` as the team name link, after it; the table keeps three columns (seed, team, club) and no new column.
   - [ ] The line uses `players.module.css` `.club` (block, muted, 12 px, 4 px top margin), the class `player-hero`, `player-identity` and the team roster table already use for a secondary line ([T1]); this is its first use on the entries tab; no new CSS.
   - [ ] Text is plain (no links): names joined with ", ", each through `pickLocalized` (vi `name`, en `nameEn` fallback to `name`); the team page carries the profile links.
   - [ ] A visually-hidden `{teams.members}: ` precedes the names, so a screen reader hears "Thành viên: ..." and sighted users see only the names; existing key `teams.members`, no new i18n key.
   - [ ] Rendered only when `roster` is present and non-empty; absent key (switch off) leaves the markup byte-identical, singles and doubles rows never get it.
   - [ ] Long rosters wrap inside the cell; at 390 px the row stays inside `ScrollRegion` with no extra horizontal overflow.
   - [ ] Team name link, seed cell and club cell unchanged; axe has no violations.
2. **Entries order** (level 1, no visual change): with the accent switch on, teams sort by the accent-free key ("Đà Nẵng" before "Zeta"); seeds still lead, player and pair rows keep their order.
3. **Public matches search** `/[locale]/events/[slug]/matches?q=` (level 1, results only): no markup change; "ha noi" finds "Hà Nội" with the switch on.
4. **Admin `/settings`** (level 6)
   - [ ] Two rows use the standard boolean editor, nothing custom: `teams.accentInsensitiveNames` in group "event", `public.entries.showTeamRoster` in group "display".
   - [ ] Labels sentence case, Vietnamese, no trailing full stop, like neighbours ("Hiện dòng ... ở trang trận"); descriptions end with a full stop and say what off does.
   - [ ] Both default false, so a fresh install behaves as before.
5. **Admin entries list and results list search** (level 1, results only): no markup or sort change.

## Searches
- [T1] `players.module.css .club` (block, muted, 12 px) is used as the secondary line in `player-hero.tsx`, `player-identity.tsx` and the P38a-checked team roster table; `groups` and `bracket` modules define their own `.club` for their own cells.
- [T2] Boolean display switches with a Vietnamese "Hiện ..." label next to the new row in `public-site-display-settings.ts`: `public.match.showSummary`, `public.match.showPath`; the editor is `{ kind: 'boolean' }` for all.
- [T3] `visually-hidden` is the shared utility class (table captions on the same page use it).

## Out of scope (unchanged)
Admin list sorting stays raw; member names are not searchable; team page, bracket, schedule and tie pages do not show the roster; withdrawn-team 404.
