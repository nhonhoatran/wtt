# Code review: P34a public team API (worktree F:/wtt-wt/p34a, uncommitted)

## Verdict
Approve with fixes. No critical issues. Fix I1 in 34a before merging; it is a one-line change plus a test. I2 and I3 are gaps between phases that the lead has to assign. Typecheck is clean, and the 12 phase/regression specs pass on `kamito_tt_w1p34a_test` (83 tests).

## Critical
None.

## Important

**I1 — A tie that was never played (walkover or DQ) shows its line-ups and names players in every rubber.**
- Where: `public-tie-detail.ts:39`, `const started = tie.status !== 'SCHEDULED'`.
- Why: 32b allows a whole-team WALKOVER or DISQUALIFIED confirm while no rubber is LIVE or OFFICIAL. Line-ups can already be saved at that point, because the desk enters them before play, and the first save creates SCHEDULED rubber rows. The tie becomes OFFICIAL, so `started` is true and the detail publishes `lineups` and `side1Players`/`side2Players` for five NOT_PLAYED rubbers. Q7 A says line-ups are public "once started", and this tie never started.
- The same check also leaks before 32b's `assertNotTie` lands: the legacy `POST match start` route can set a tie LIVE with no rubber started.
- Repro: in `public-team-events.e2e-spec.ts`, call `lineups(semis[1])`, then `match.update({ status: 'OFFICIAL', resultType: 'WALKOVER', winnerSide: 1 })` with no rubber rows. `GET events/:slug/matches/:no` returns non-null `tie.lineups` and named rubber players.
- Fix: derive "started" from the rubbers already loaded, `const started = row.teamRubbers.some((r) => r.status !== 'SCHEDULED');`, and add the walkover case to the spec.
  - This stays correct after a 32b reopen: rubbers are kept, so names stay published.
  - It also stays correct after a forced reset to SCHEDULED that keeps OFFICIAL rubbers.

**I2 (crosses phases, cache tags) — Renaming a team will not refresh schedule, match detail or the results strip.**
- 31b must not touch `revalidation/**` (34a owns it). Yet 31b adds `PATCH /admin/entries/:entryId/team`, the member add/remove routes and the captain route, and all of them must be registered in `ROUTE_TAG_RULES`.
- The closest existing mutation, `entry.update`, maps to `entryChangeTags` (`packages/shared/src/public-cache-tag-sets.ts:13`). That covers event, draw and groups but not `schedule-<slug>`, `match-<slug>-<no>` or `results-strip`.
- The team name appears on every tie card (schedule, live/completed lists, strip) and on the match detail page. After a rename those pages keep the old name until their TTL expires.
- Fix in 34a:
  - Add `'team.update'` to `CACHE_TAGS`: `entryChangeTags(c)` + `t.schedule(slug)` + the match tags of the team's ties + `t.resultsStrip()`.
  - Add a `loadTeamTagContext(db, entryId)` (event slug, sub-event code, `matchNos` of matches where the entry is a side) in `public-tag-context.ts`.
  - Pre-register the 31b routes: rename → `team.update`; member add/remove and captain → `entry.update`. The team page and the event player count are both under `event-<slug>`, so `entry.update` is enough for those routes.
- Otherwise the lead has to explicitly grant 31b these two files.

**I3 (crosses phases, privacy and correctness) — Old line-up and rubber rows outlive a change of side, and the public detail trusts them.**
- `loadPublicTie` publishes every `TeamTieLineup` row of the match.
- Some flows change a tie's side entry but keep its `TeamTieLineup`/`TeamRubber` rows:
  - `reopen-apply.ts:45-58`: `RESET_RESULT` wipes only Game rows, and cleared sides keep their rows.
  - `draw.replace-entry` and `withdraw-entry`.
  - A 31b member removal that leaves an unstarted slot.
- Once the tie starts with the new opponent, any slot that is not re-saved still names the previous team's players under the new team, and old rubber results reappear.
- Fix: in 32b, delete the tie's line-ups and rubbers whenever its result is reset or a side entry changes. In 31b, member removal deletes that player's unstarted line-up slots.
- Optional guard in 34a: select both sides' `competitor.team.members.playerId` in `TIE_SELECT`, which costs no extra query, and drop line-up rows whose player is not a member of that side's team.

## Minor
- **M1** `public-tie-detail.ts:38`: `findUniqueOrThrow` returns a 500 if the match disappears between the detail read and the tie read (draft draw deleted). Use `findUnique` and return `null`.
- **M2** `PUBLIC_TIE_RUBBERS_SELECT` (`public-live-games.ts:39`) adds one batched relation read to every bracket, card list, schedule, strip and group read, singles included. It also loads OFFICIAL rubbers of OFFICIAL ties that are never used. Narrow it to `where: { status: 'OFFICIAL', match: { status: 'LIVE' } }`. Per-card cost is unchanged (`public-card-query-cost` passes).
- **M3** Team page for a WITHDRAWN team: the bracket still shows the team side with its `slug` (the walkover loser, kept on purpose by `publicScope`), but `team()` returns `data: null` because of `publicScope.entry` CONFIRMED. A 34b link from that side therefore reaches an empty page. Either widen the team-page entry filter to "CONFIRMED, or a side of a public match", or have 34b not link withdrawn teams (it cannot tell today).
- **M4** `PUBLIC_TEAM_PAGE_TAGS` lives in the API and only the test reads it. 34b has to tag its fetch with exactly `event-<slug>` and `schedule-<slug>`. Pass this to 34b, or move the constant to `packages/shared` later (31a owns packages).
- **M5** `public-entry-page.query.ts` sort: for team rows both CASE branches are NULL, so teams sort by seed then `e.id` (a random uuid order). See Q1 below.
- **M6** Test gaps in `public-team-events.e2e-spec.ts`:
  - walkover/DQ tie (I1);
  - team page of an unpublished event, and of a withdrawn team;
  - SCHEDULED tie card totals (`games1/games2` null).
  - Singles `team: null` is covered by the regression specs only.
- **M7** `countPlayers` counts every roster member of a confirmed team, including members who never play. That matches the comment and the spec; mentioned only for awareness.

## Verified
- **`toSide` team branch:**
  - team sides give `players: []` and `team {slug,name,nameEn,club}`, with no member names;
  - PLAYER/PAIR sides are unchanged with `team: null`;
  - champions, groups, entries, bracket, cards, schedule and strip all go through `toSide`.
- **SCHEDULED tie:** `lineups: null`, and every rubber has `side1Players`/`side2Players` = `[]`.
  - The card selects keep rubbers out of the payload (`PUBLIC_TIE_RUBBERS_SELECT` is read for computation only).
  - No other public path exposes line-ups: player profiles do not read `TeamTieLineup`.
- **Public-name rules:** rubber and line-up players and team members go through `toPlayerName`. The display name replaces the legal name and suppresses `fullNameEn`; the slug appears only for a public, active, unmerged profile. This is the same rule as sides (test checks the hidden legal name). No birth year, phone or email is selected.
- **Rubber states:** `tieScore(..., { tieOfficial })` gives NOT_PLAYED after a majority and for a 0-rubber OFFICIAL tie; a missing row is SCHEDULED.
  - LIVE rubber totals count finished games with the tie's resolved format, the same as 32b's `resolveMatchFormat`.
  - OFFICIAL, RETIRED and WALKOVER rubbers keep their stored `games1/games2`.
  - DISQUALIFIED cannot occur at rubber level (`saveRubberBody`).
- **Tie card totals:** LIVE = OFFICIAL rubbers won; otherwise the stored values; `games: []`.
- **Team page scoping:**
  - `Team.slug` is globally unique, but the query requires a CONFIRMED entry in a sub-event of `publicScope.event(slug)`, so an unpublished or cancelled event, or another event's team, returns `{data:null}`;
  - ties are restricted to `publicScope.match(slug)` (published draws, no BYE);
  - returning `{data:null}` instead of 404 follows the controller's documented convention.
- **Query cost:**
  - team page: 2 queries plus Prisma relation batches;
  - tie detail: +1 query for ties only, none for singles;
  - event player count: still one SQL statement (the LEFT JOIN on `TeamMember` matches nothing for non-team competitors);
  - no N+1.
- **Cache tags:**
  - the team page is invalidated by lifecycle (schedule), result, entry, draw, event, schedule, sub-event and player mutations (new coverage test);
  - `entriesOfPlayers` now refreshes team pages and tie details when a member is renamed or merged;
  - team sides give no profile slugs, as Q7 intends.
- **Singles and doubles do not regress:** `publicMatchTotals` falls back to `publicGameTotals` when there is no tie format, and the regression specs pass.
- **File sizes:** every changed or new file is under 200 lines; the largest is `public-team-events.e2e-spec.ts` at about 188.
- **`team-schema.e2e-spec.ts`** now expects the team side.

## Answers to the implementer's questions
1. **Should teams sort by name in `public-entry-page.query.ts`?** Yes. Without it the order within a seed is uuid order, so the entries tab looks shuffled. Add `LEFT JOIN "Team" t ON t."id" = c."teamId"` and a first CASE branch `WHEN c."teamId" IS NOT NULL THEN lower(t."name")`. A team sub-event holds only teams, so they are never mixed with player names. There is no normalized team-name column, and `lower()` under `COLLATE "C"` puts "Đ" after "z"; accept that in v1 and leave a normalized column to W8.
2. **Should the `sideNamed` search match team names in v1?** Yes, team names only. Add `{ team: { OR: [{ name: { contains: search.text, mode: 'insensitive' } }, { nameEn: { contains: search.text, mode: 'insensitive' } }] } }` to the competitor OR, plus one test. Without it, searching a team's name on the matches tab returns nothing. Do not match member names: rosters are public on the team page, but search by member is profile scope (Q7 B), and it would make the result depend on roster rather than on who plays. Diacritic-insensitive team search waits for a normalized column (W8).

## Unresolved questions
- I2: who owns the team mutation tags, 34a (pre-register) or 31b (granted the two revalidation files)?
- I3: confirm 32b clears line-ups and rubbers on a result reset or side change; 32b's spec does not say.
- M3: should a withdrawn team keep a team page?
- 31b slug helper: the output must match `PUBLIC_URL_PART_PATTERN` (`[A-Za-z0-9_-]{1,128}`) or `parsePublicCode` rejects it. Vietnamese must be transliterated to ASCII.

**Status:** DONE_WITH_CONCERNS
**Summary:** 34a is sound: no critical issues, privacy holds while a tie is SCHEDULED, singles do not regress, typecheck is clean and 83/83 tests pass in the 12 phase/regression specs. One leak must be fixed in 34a: line-ups show for walkover or DQ ties (I1).
**Concerns/Blockers:** I1 needs a one-line fix plus a test. I2 (team rename tags) and I3 (old line-ups after a side change) need the lead to assign them between 31b, 32b and 34a.

## Lead follow-up (fix round)
- **Fixed in 34a** (163/163 regression on kamito_tt_w1p34a_test):
  - I1: started = some rubber not SCHEDULED;
  - I3 guard;
  - I2: team.update mutation and loadTeamTagContext;
  - entries sorted by team name;
  - sideNamed searches team names;
  - M1.
- **Assigned:**
  - 31b: route rules, ASCII slugs, stale-row cleanup on member, withdraw and replace; team rename, roster and captain switch to team.update at merge.
  - 32b: clear line-ups and rubbers on reset or side change.
  - 34b: the team page fetch is tagged event-<slug> + schedule-<slug>.
- **W8:**
  - M2: rubber select only for LIVE ties;
  - M3: no page for a withdrawn team;
  - a normalized name column for sorting and searching names with diacritics.
