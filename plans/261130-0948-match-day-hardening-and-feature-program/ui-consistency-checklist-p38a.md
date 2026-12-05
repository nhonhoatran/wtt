# UI-consistency checklist — P38a public team privacy, team links, registration error copy

Snapshot 2026-12-05 at `ce62637`. Client only (`apps/client`); no admin surface. Reference: [W7 checklist](ui-consistency-checklist-w7.md) lines K, L. If this file and the code disagree, the code wins.
Levels: 1 as asked · 3 page named · 4 shared piece · 6 majority · 7 reference chosen.

## Surfaces and rules
1. **Tie page** `/[locale]/events/[slug]/matches/[matchNo]` (level 4, no visual change)
   - [ ] `TieLineups` keeps its `<div className={styles.lineups}>` > `h3.lineupTeam` + `dl.lineup` markup and classes.
   - [ ] Each `<dl>` is named by its `h3` (`aria-labelledby`, deterministic id `lineup-{matchNo}-{side1|side2}`); no `aria-label`.
   - [ ] Player names render through one `PlayerNames` component (links to `/{locale}/players/{slug}` as before, " / " separator unchanged).
2. **Team page** `/[locale]/events/[slug]/teams/[teamSlug]` (level 4, no visual change)
   - [ ] `TeamRosterTable` row markup identical: `<th scope="row" class=nameCol>` name link + captain mark `playerStyles.club`.
3. **Schedule session table** `/[locale]/events/[slug]/info` (level 3 W7 grant: cells link to team page)
   - [ ] Team sides get `eventSlug`, so the name is a `Link.inlineLink` to `/{locale}/events/{slug}/teams/{teamSlug}`; same link class as bracket/card/table cells ([T1]).
   - [ ] Singles/doubles cells keep identical markup (`SidePlayers` ignores `eventSlug` for non-team sides).
   - [ ] Winner/club spans in the cell unchanged; no new CSS.
4. **Account registration** `/[locale]/account` (level 6)
   - [ ] New copy key `account.errors.TEAM_REGISTRATION_UNSUPPORTED` in vi and en, next to the other domain codes; sentence case, ends with a full stop, polite vi register as neighbours ("Vui lòng ...").
   - [ ] `i18n-keys` test keeps vi and en key sets equal.

## Searches
- [T1] `eventSlug=` on `SidePlayers`: bracket-match-cell, standings-row-cells, match-card, match-scoreboard, match-table, entry-table all pass it; schedule table and match-score-table did not. Still plain text (out of scope here): bracket-champion.tsx, the event overview champion, player-results-table.tsx:41-42.
- [T2] Match meta `<dl>` is named by `aria-label`; the line-ups are the only heading-named `<dl>` (`aria-labelledby`), agreed.
- [T3] Locator `Thứ tự thi đấu ·` appeared only in `apps/client/tests/e2e/team-events.spec.ts`; the locator was removed at HEAD (now `dl[aria-labelledby^="lineup-"]`).

## Out of scope (unchanged)
Champion box and overview champions stay plain text; self-links on the team page; "Đôi" chips; English "Matches"/"Rubbers".
