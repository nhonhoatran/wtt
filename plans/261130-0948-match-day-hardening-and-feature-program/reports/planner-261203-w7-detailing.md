# Planner report — W7 detailing (2026-12-03, HEAD 464cd60)

Phase files 31a, 31b, 32a, 32b, 33a, 33b, 34a, 34b written (8). `plan.md` has the W7 table + groups paragraph, Later-waves row W7 → "detailed above", W8 row gains W7 follow-ups, owner action 11 (deploy), effort line. `file-ownership-matrix.md` has § W7. The UI checklist `ui-consistency-checklist-w7.md` is folded in: Blocking 1–5 mapped to phases, deviations below. Validation Session 6 not written (lead).

## Groups
| Group | Phases | Why |
|---|---|---|
| X | 31a alone | one additive migration + presets/tie score/contracts + compile-through (API, worker, client fixtures) |
| Y | 31b ‖ 32a ‖ 34a | team entries API vs pure engine vs public read API; file-disjoint; 34a reads team tables directly (fixtures), not 32b's routes |
| Z | 32b ‖ 33a ‖ 34b | tie writes API vs admin entries/roster UI (needs 31b only) vs client (needs 34a only) |
| AA | 33b alone | admin tie drawer needs 32b's routes and payload |

Estimates: 31a 2 d, 31b 2, 32a 1, 34a 1.5, 32b 2.5, 33a 1.5, 34b 2, 33b 2 → ~14.5 d agent work, ~8.5 d critical path (X 2 + Y 2 + Z 2.5 + AA 2).

## Phases (one line each)
- **31a** migration `add_team_events` (TEAM in `CompetitorKind`/`CompetitorType`, `Team`, `TeamMember`, `TeamTieLineup`, `TeamRubber`, `Competitor.teamId` + widened CHECK, `SubEvent.teamFormat`, `GroupStanding.rubbersFor/Against`); shared 4 presets + `rubberPlayerIds`/`slotsUsedBy` + `tieScore` (NOT_PLAYED derived) + team/public contracts + 2 tiebreak criteria + member eligibility; dev seed MT/WT/XT + ITTF team rule; fixtures; compile-through.
- **31b** team entry/rename/roster/captain routes (entry row lock, max from preset, one team per player per sub-event, eligibility with override, no removal after playing); sub-event TEAM rules (format required, no ranking/qualifying/best-placed, format locked by draw); refusals in singles entry route, online registration, import; seed suggestion UNAVAILABLE; merge re-keys members/line-ups; event players + check-in via members; entries export; `toEntryBrief` roster.
- **32a** engine: tie contribution (rubbers, games, points over rubbers; walkovers), `RUBBER_RATIO` + head-to-head variant, rows carry rubbers.
- **34a** public: `PublicSide.team`, tie live score from rubbers, `PublicMatchDetail.tie` (line-ups/players hidden until the tie starts), team page route + tags, groups rubbers, entries as teams, champion/count.
- **32b** line-up + rubber routes on the tie's version and W6 scope; rubbers confirmed in order; deciding rubber applies the tie result through an extracted `applyOfficialResult` (advance/standings unchanged); guards refuse start/progress/amend/normal confirm on ties; tie walkover only before play; tie view; standings loader; roster for busy/conflict/auto-schedule; duration × rubbers; sheet rubber rows.
- **33a** admin: "Đồng đội" kind (ranking keeps its own 2-kind options), unit/title maps, "Thể thức đồng đội" field, add-team form, roster modal, table cell + "Thành viên", audit labels.
- **34b** client: helpers name teams (callers untouched), scoreboard avatar, tie rubbers + line-ups on the match page, team page, team lists/counts, standings "Trận con", i18n vi/en, Playwright.
- **33b** admin: tie drawer (line-up editor, rubbers table, rubber score panel reusing `GameScoreInputs`), next-rubber flow, standings "Trận con", tie sheet grid.

## Findings from the code (drive the design)
- Competitor already anticipates teams: `players-and-entries.prisma:86` "TEAM is added later"; CHECK `Competitor_type_matches_reference` in `migrations/20261112074412_add_players_pairs_competitors/migration.sql:108-111` must be widened. PG 55P04: new enum value cannot be used in the same migration → CHECK compares `"type"::text`.
- No `switch` on CompetitorType anywhere; ~16 ternaries `player ? [p] : pair ? [a,b] : []` (e.g. `entry-view.ts:21`, `match-view.ts:26`, `busy-match-warnings.ts:14`, `auto-schedule-data.ts:28`, `schedule-conflict.service.ts:27`, `public-bracket.serializer.ts:64`, `event-player-overview.query.ts:103-107`, worker `load-sub-event-results.ts:108-111`, `validation-context.ts:61` with a `pair!` assertion) → a TEAM side would silently show no players; each is owned by a phase (31b/32b/34a) or left safe because TEAM never reaches it (registration, import, ranking).
- `prisma.match.*` is queried at 85 sites in 51 files (API, worker, db) → rubbers as Match rows would need a `tieId` filter everywhere; rejected for `TeamRubber`.
- Single entry creation point `entries/entry-creation.service.ts:39-49`; single competitor factory `packages/db/src/domain/competitors.ts:27` (count-based PLAYER/PAIR).
- Draw generation is entry-agnostic (`draw-params.service.ts:75-77` uses id/seed/pointsAtEntry only) → groups, knockout, 3P reuse as is. Seeding needs ranking (`draw-seed-suggestion.service.ts:46-74`) → UNAVAILABLE for TEAM.
- Standings derive games/points from Game rows (`group-match-scoring.ts:56-76`, loader `group-standings.service.ts:51-60`); a tie has none → engine tie branch fed by the loader; criteria switch `tiebreak-resolvers.ts:36-56`.
- Confirm path `match-result.service.ts:37-75` (validate, OFFICIAL write, `advanceWinner/advanceLoser`, `standings.recompute`) → extracted so a deciding rubber reuses it verbatim.
- Duration per match `scheduling/match-duration.ts:10` (format `estimatedMinutes`) → × rubber count for ties.
- Ranking: `rankingListId` already optional (`sub-event-dtos.ts:27`); list/kind fit `sub-event-ranking-list.ts:7-13`; ranking engine and contracts stay SINGLES/DOUBLES.
- Registration: only kind guard `registration-submit.service.ts:52`; registration rows are player A/B shaped (`online-registration.prisma`) → teams refused/hidden.
- Public sides have no name field (`public-bracket-contract.ts:22-27`); client names come from `side-name.ts:5` (" / " join, 33 calls in 17 files per checklist T8) → `PublicSide.team` + helper-only change.
- Admin `COMPETITOR_KIND_OPTIONS` (`discipline-form.tsx:17-25`) is re-exported to 4 ranking screens (`ranking-labels.ts:1`) → ranking gets its own options before TEAM is added (33a step 1).
- Files near 200 lines touched: `draws-and-matches.prisma` 197 (new models in `teams.prisma`), `match-drawer-body.tsx` 187 (untouched; tie body new file), `match-sheets-print-page.tsx` 183, `sub-events.service.ts` 184, `cache-tags.ts` 177, `public-data.ts` 157, `public-event-detail.query.ts` 155.

## Research notes (team formats, focused)
- ITTF Handbook 3.7.5 (group order: match points; among tied, results between them — match points, then for team events individual matches won/lost ratio, then games, then points) — basis for 32a. Handbook text not re-fetched this pass (web limit); wording from the 2020+ handbook as recalled, cross-checked with the ITTF/ATTU systems below.
- 5 singles, 3 players, A-X, B-Y, C-Z, A-Y, B-X (World Championships / Asian Team Championships): [ITTF-ATTU 2025 playing system](https://wttwebcmsprod.blob.core.windows.net/imagedocuments/2025_ATTC_Playing%20System.pdf_1753957790107), [allabouttabletennis systems of play](https://allabouttabletennis.com/competition-and-tournament-systems-of-play.html).
- 4 singles + 1 doubles, 2–4 players, A-X, B-Y, doubles, A-Y, B-X (Corbillon-style); doubles pair need not be named until the end of the preceding singles; tie may end once a team cannot be caught: [allabouttabletennis](https://allabouttabletennis.com/competition-and-tournament-systems-of-play.html).
- Olympic system, doubles first: BC-YZ, A-X, C-Z, A-Y, B-X; team match ends when one side wins 3 of 5: [ITTF: doubles-first Olympic system](https://ittf.com/2018/02/21/doubles-first-proposed-olympic-system-tested-london), [Wikipedia 2016 Olympic team events](https://en.wikipedia.org/wiki/Table_tennis_at_the_2016_Summer_Olympics_%E2%80%93_Women%27s_team).
- 9-singles and 6S+1D systems exist (league use) — not offered (YAGNI). The 3-rubber "đơn – đôi – đơn" preset is a local amateur convenience, not an ITTF system (Q1 lets the user drop it).
- "MLP" in the roadmap gap table (`development-roadmap.md:172`) is a pickleball-league style (mixed doubles rubbers + a singles tiebreaker); not checked further (search limit) and not in v1.

## Migration (one, additive; deploy after the W7 gate, outside match hours)
- 31a `<ts>_add_team_events`: `ALTER TYPE "CompetitorKind" ADD VALUE 'TEAM'`, `"CompetitorType" ADD VALUE 'TEAM'`; tables Team (slug unique), TeamMember (PK team+player, FK Player Restrict), TeamTieLineup (PK match+side+slot, FK Match Cascade, Player Restrict, CHECK side), TeamRubber (unique match+number, FK Match Cascade, CHECKs); `Competitor.teamId` unique FK Restrict; Competitor CHECK dropped/re-added with a `::text` TEAM branch; `SubEvent.teamFormat TEXT`; `GroupStanding.rubbersFor/rubbersAgainst INT DEFAULT 0`. No backfill.
- Locks: CHECK re-add scans Competitor (small) under ACCESS EXCLUSIVE; ADD COLUMN with constant default is metadata-only on PG 17; new tables lock nothing existing except FK targets (SHARE ROW EXCLUSIVE on Match/Player briefly). Set `lock_timeout`.
- Rollback SQL sketch in 31a (step 0 deletes TEAM data only if any exists; drop tables/columns; old CHECK; enum swaps as W6). Rehearse on a `_test` DB at the gate.
- Code rollback: safe until a TEAM discipline exists (old Prisma client cannot read the value) → owner action 11.

## Validation questions for the user (recommendation first; plain wording for asking in Vietnamese)
1. **Tie formats and when a tie ends (31a/32b).** A) Four ready formats chosen per sub-event: "5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)", "4 đơn 1 đôi (A-X, B-Y, đôi, A-Y, B-X)", "Đôi trước, 4 đơn (BC-YZ, A-X, C-Z, A-Y, B-X)", "3 trận: đơn, đôi, đơn"; each individual match uses the sub-event's match format (e.g. 5 ván 11 điểm); the tie stops as soon as one team has won the majority (3 of 5, 2 of 3), the rest show "Không thi đấu". B) Same formats but all matches are always played (the desk confirms the tie at the end). C) A custom order editor (BTC types any sequence, incl. MLP-style mixed doubles) — more work, later.
2. **Teams and rosters (31b/33a).** A) BTC adds each team (name, CLB) in "Danh sách đăng ký", then members from existing player profiles (or creates a profile); team size follows the format (5 đơn: 3–5 VĐV; 4 đơn 1 đôi: 2–4; đôi trước: 3–4; 3 trận: 2–3); gender/age rules of the discipline and category apply to each member (BTC can override with a reason); one team per player per sub-event; captain optional (display only); a member who has played cannot be removed; no online registration and no Excel import for team sub-events; fee per team. B) A, plus captains register their team online (new registration flow). C) A, with min/max team size typed per sub-event.
3. **Line-ups (32b/33b).** A) Before a tie, the desk or the tie's umpire enters each team's order in the score drawer (side 1 takes A/B/C, side 2 X/Y/Z; no coin-toss record); a letter cannot change once its first match has started; the doubles pair (where the format allows free choice) can be named just before the doubles match. B) Captains submit orders from their account before the tie.
4. **Entering results and fixing mistakes (32b/33b).** A) Scores are entered per individual match in the tie drawer (same game grid as today), confirmed in order; the tie becomes official by itself when decided and the winner moves on; a no-show team = walkover on the whole tie (only before any match started); to correct a decided tie, reopen it (existing rules, password re-entry) and re-enter the match. B) A separate "Chốt trận đồng đội" button after the matches (one more step, allows playing on).
5. **Group standings for teams (32a/32b).** A) ITTF: tie points from the group rule (2 win / 1 loss / 0 walkover), then among tied teams: points between them, individual matches won/lost ("Trận con"), games, points; BTC uses a rule "Đồng đội (ITTF)"; team events may use groups → knockout and a third-place match, but not qualifying rounds or best-placed slots (v1). B) No "Trận con" level: individual matches counted as "ván" (no schema change, misleading labels, one tiebreak level lost).
6. **Ranking points (31b/33a).** A) Team events give no individual ranking points; the ranking field is hidden for team sub-events. B) Every player who played at least one match gets points per stage (needs a third rule kind and a decision on who counts).
7. **Public pages (34a/34b).** A) Team names everywhere (bracket, groups, schedule, boards); a tie page lists each individual match with players and games, and both orders once the tie has started; a team page `/events/{event}/teams/{team}` with members, captain and ties; the entries tab lists teams; individual matches have no own page/number; player profiles do not list team matches yet. B) A, plus team matches on player profiles with "Đội: {team}". C) Each individual match gets its own match number and public page (UI checklist proposal; needs a different data model, much larger).
8. **UI pieces and defaults (checklist Q1–Q4, one answer).** A) Accept the checklist defaults and new files (add-team form, roster modal, tie drawer body + line-up editor + rubbers table, client tie table/line-ups/team page, presets in shared), copy ("Đồng đội", "Đội", "Thành viên", "Đội trưởng", "Thứ tự thi đấu", "Trận đồng đội", "Trận {n}", "Trận con", profile "Đội:"), with the planner's departures below; the letter chip is a local copy (no shared `.chip` extraction). B) List the changes.

## Lead decisions taken as defaults (technical; record in Session 6)
- Tie = `Match`; rubbers = `TeamRubber`; rubber players derived from `TeamTieLineup` + preset; unplayed = derived `NOT_PLAYED`.
- Rubber writes version on the tie (`Match.version`), use the tie's W6 umpire scope, tags `match.saveProgress` / `match.confirm` (no new cache mutation); team page tags = event + schedule.
- Rubbers confirmed strictly in order; re-confirming an OFFICIAL rubber after a tie reopen needs `matches.amend`; tie `amend` refused (reopen instead).
- Rubber result types NORMAL / RETIRED / WALKOVER (no DQ per rubber); UMPIRE no WALKOVER (W6 rule).
- Tie duration = estimate × rubber count (worst case); busy/conflict checks use the whole roster.
- Team `slug` global unique (`name`, `-2` on clash); public team URL by slug.
- Rubbers created at the first line-up save (no draw-generation change); `teamFormat` locked once a draw exists.
- Seed MT/WT/XT + ITTF team rule in dev seed only; production via admin (owner action 11).
- No new AppSetting; schedule/results exports unchanged (team name via `displayName`), entries export lists team + members.

## Checklist reconciliation (deviations from its defaults)
- Rubbers are not Matches: no rubber `matchNo`, no rubber public page, no `?match={rubberId}` drawer route, no "← Trận đồng đội" links; rubbers edited in a panel inside the tie drawer (33b) and listed on the tie page (34b).
- Blocking 3 unplayed state: derived `NOT_PLAYED` in views, not a `MatchStatus` value.
- Blocking 4 "team-scoped roster lookup": the tie detail carries both rosters (`TieView.rosters`), no extra endpoint.
- Blocking 5 `nextOnTable`: the drawer stays on the tie and opens `nextRubber`; list jump only after the tie is OFFICIAL.
- Public team route `/events/[slug]/teams/[teamSlug]` (checklist `[teamCode]`).
- Roster limits from the preset (no sub-event fields) — checklist (C) [scope] lines dropped unless Q2 C.
- Seed rows MT/WT/XT dev-only.

## Risks worth the lead's eye
1. Missed PLAYER/PAIR ternary shows an empty team side (31b/32b/34a own the listed sites; full team-event e2e in each).
2. `applyOfficialResult` extraction regressing normal confirms (32b step 1 alone, all match suites first).
3. Enum value used in the migration (55P04) and code rollback after TEAM data exists (31a, owner action 11).
4. Parallel `_test` DBs in Y and Z (two API e2e/Playwright runners each); lead assigns `PHASE_TEST_ENV` per phase.
5. 34b `SidePlayers` link needs the event slug at call sites; default renders plain text where the slug is not passed.

## Unresolved questions
- The 8 validation questions above.
- Organizer practice in VN: which formats are actually used (is the 3-rubber "đơn – đôi – đơn" common, or "đôi – đơn – đơn")? Do organizers let captains pick home/away letters by coin toss (not recorded in v1)?
- ITTF Handbook 3.7.5/3.7.6 exact wording not re-fetched (web search limit hit during research); formats cross-checked with ATTU and secondary sources only.
- "MLP" meaning in the roadmap (pickleball-style team league?) not confirmed with the user.
