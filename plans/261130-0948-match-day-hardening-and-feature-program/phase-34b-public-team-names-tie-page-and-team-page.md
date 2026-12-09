# Phase 34b — Public: team names everywhere, tie page, team page, team lists (Group Z)

**Status: completed** (14ca4e9) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-34b-public-team-names-tie-page-and-team-page.md`
Blocked by: 34a (payloads). Parallel with: 32b, 33a (file-disjoint). Only Playwright runner in Z (real API on its own `_test` DB). Run ui-consistency (implementing → verifying) against `ui-consistency-checklist-w7.md` (B client), (J), (K), (L).

## Related Code Files
- **Create:** `apps/client/src/components/matches/{tie-rubbers-table.tsx, tie-rubbers-table.module.css, tie-lineups.tsx}`; `apps/client/src/components/teams/{team-roster-table.tsx, team-header.tsx}`; `apps/client/src/app/[locale]/events/[slug]/teams/[teamSlug]/page.tsx`; `apps/client/src/components/events/entry-count-label.ts`; `apps/client/tests/e2e/team-events.spec.ts`; `apps/client/tests/e2e/support/team-events-world.ts`; `apps/client/tests/unit/side-name.test.ts`
- **Modify:**
  - helpers: `apps/client/src/components/matches/side-name.ts` (:5,:8 team first), `apps/client/src/components/players/side-players.tsx` (:9 team link)
  - match page: `apps/client/src/app/[locale]/events/[slug]/matches/[matchNo]/page.tsx` (:81-93 tie → rubbers + line-ups instead of `MatchScoreTable`), `apps/client/src/components/matches/match-scoreboard.tsx` (:28-35 one avatar for a team)
  - lists: `apps/client/src/app/[locale]/events/[slug]/players/[subEventCode]/page.tsx`, `apps/client/src/components/players/entry-table.tsx` (:25-26 team row + roster line), `apps/client/src/app/[locale]/events/[slug]/groups/[subEventCode]/page.tsx` (:62 count), `apps/client/src/components/events/sub-event-cards.tsx` (:33 count), `apps/client/src/components/groups/standings-row-cells.tsx` (:22-37 title by kind + "Trận con")
  - data: `apps/client/src/lib/public-data.ts` (157 lines: + `getTeam`)
  - copy: `apps/client/src/i18n/{vi,en}.json`
- **Delete:** none
- **Must not touch:** the 17 caller files of `sideName`/`sideClubs`/`SidePlayers` (helpers only, checklist (J)); `player-match-perspective.ts`/profile (Q7 A); packages; API; admin; `docs/**`.

## Context Links
- Decision Q7 A (public scope) + Q8: `reports/planner-261203-w7-detailing.md`. Checklist (J) helpers only; (K) tie page holders; (L) team page as `players/[subEventCode]`, tokens on base 4, letter chip like `.seed` (third copy → write a fourth local copy unless Q8 accepts the shared `.chip` extraction; default: local copy with margins on the base).
- **Deviation (design):** rubbers have no own match page/number → rubber rows do not link; no "← Trận đồng đội" back link.
- Contracts copied (31a/34a): `PublicSide.team {slug,name,nameEn,club} | null` (team sides `players: []`); `PublicMatchDetail.tie {format, lineups: {side1,side2: {slot, player: PublicPlayerName}[]} | null, rubbers: PublicTieRubber[]} | null`; `PublicTieRubber {number, kind, side1Slots, side2Slots, side1Players, side2Players, state 'SCHEDULED'|'LIVE'|'OFFICIAL'|'NOT_PLAYED', winnerSide, games1, games2, games}`; `PublicGroupStandingRow.rubbersFor/rubbersAgainst`; `GET /public/events/:slug/teams/:teamSlug` → `PublicTeamPage {team, subEvent{code,name,nameEn}, members: (PublicPlayerName & {isCaptain})[], ties: PublicMatchCard[]}`; `PublicSubEventSummary.competitorKind` incl. `'TEAM'`.

## Overview
Priority P1. Effort ~2 d. Visitors see team names on brackets, groups, lists and boards; a tie page shows each rubber and, once started, the two orders; a team page lists members and ties.

## Requirements (copy via dictionaries only; vi / en)
- `sideName(side, locale)` → `team.nameEn ?? team.name` (en) / `team.name` (vi) when `team`; `sideClubs` → `team.club ?? ''`; `SidePlayers` → team name linked to `/{locale}/events/{slug}/teams/{team.slug}` with `styles.inlineLink` (needs the event slug: pass via an optional prop defaulting to plain text when absent; callers unchanged).
- Scoreboard: team → one `InitialsAvatar` of the team name.
- Tie page: replace `MatchScoreTable` by `h2.section-title` `match.rubbers` "Các trận" / "Matches" + `TieRubbersTable` (in `ScrollRegion`, hidden `<caption>`; columns `match.rubberNo` "Trận {n}" / "Match {n}" · side 1 letters + players · score `games1–games2` + games line as match-table.tsx:77 · side 2 · `StatusPill`, NOT_PLAYED → `match.notPlayed` "Không thi đấu" / "Not played"); then `h2` `match.lineups` "Thứ tự thi đấu" / "Order of play" + `TieLineups` (two `<dl>` slot → player link, D1/D2 → "Đôi" / "Doubles"); line-ups hidden when `tie.lineups` is null; score caption `match.tieScoreCaption` "Tính theo số trận thắng" / "Matches won".
- Team page `teams/[teamSlug]`: `EventShell active="players"`, `eventPageMetadata`; `h2.section-title` "{team} · {sub-event}", club line; `TeamRosterTable` ("#" · `teams.player` "VĐV"/"Player" with profile links · "CLB"/"Club", captain mark `teams.captain` "Đội trưởng"/"Captain"); `h2` `teams.ties` "Các trận đồng đội" / "Team matches" + `MatchTable`; `EmptyState` when no ties; `notFound()` on 404.
- `players/[subEventCode]` for TEAM: rows = teams (name links to the team page, roster as one secondary line `.club` style); count via `entryCountLabel(kind, n)` → `event.overview.entriesTeams` "{n} đội" / "{n} teams" (also groups page :62 and sub-event cards :33; replaces the binary ternaries).
- Standings: header `groups.team` "Đội"/"Team" for TEAM; extra column `groups.rubbers` "Trận con" / "Rubbers" `{for}-{against}`.
- Never print "Đồng đội:" (`players.resultsTable.partner`) for a team; profiles unchanged (Q7 A).
- CSS: tokens only (`var(--…)`), spacing on base 4; letter chip = `--radius-button`, `--color-surface-muted`, `--color-text-muted`, 11px/600.

## Implementation Steps
1. Helpers + unit test; scoreboard.
2. Tie page pieces; team route + data fetcher; lists/standings/counts.
3. i18n vi+en; Playwright world (seeds a published TEAM event with a LIVE and an OFFICIAL tie by writing team, line-up and rubber rows directly, like the other worlds — 32b's write routes run in parallel and must not be needed) + spec; ui-consistency verifying; Lighthouse spot check on the tie page.

## Tests (F = must fail on HEAD)
- **F** `side-name.test.ts`: team side → team name (vi/en), clubs → team club; player/pair unchanged.
- **F** `team-events.spec.ts`: bracket cell shows team names (no " / " roster); OFFICIAL tie page lists 5 rubbers with "Không thi đấu" on 4–5 and both orders; SCHEDULED tie page has no "Thứ tự thi đấu"; LIVE tie score updates after auto-refresh; team page shows members, captain and ties, link from the bracket works; entries tab shows "{n} đội"; group table has "Trận con"; axe clean on tie and team pages; en locale strings.
- Regression: `event-pages.spec.ts`, `knockout-formats.spec.ts`, `matchday-refresh-and-board.spec.ts`, `rankings-and-players.spec.ts`, `accessibility.spec.ts`; client unit + `test:print`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:print
pnpm --filter @kamito/client exec playwright test tests/e2e/team-events.spec.ts tests/e2e/event-pages.spec.ts tests/e2e/knockout-formats.spec.ts tests/e2e/matchday-refresh-and-board.spec.ts tests/e2e/rankings-and-players.spec.ts tests/e2e/accessibility.spec.ts
```

## Todo List
- [ ] F tests red on HEAD · [x] side helpers · [x] scoreboard · [x] tie rubbers + line-ups · [x] team page · [x] lists/counts/standings · [x] i18n vi+en · [x] Playwright · [ ] ui verifying

## Success Criteria
- Every public surface of a team event names teams; tie and team pages pass axe; singles/doubles pages unchanged (existing specs green).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| `SidePlayers` needs the event slug at 17 call sites | M×M | optional prop; without it the team name renders as plain text (no caller edits); bracket/standings/entries pass it where the slug is already in scope only if the checklist verifying asks |
| `public-data.ts` passes 200 lines | L×L | +1 fetcher (~5 lines) |
| Dictionaries conflict | L×M | only this phase edits i18n in W7 |

## Security Considerations
- Renders only public payload fields; no new client storage.

## Next Steps
- Gate (W7). Docs: `public-site.md` (team page, tie page, line-ups after start).

## Unresolved questions
- Q7 B: profile rubber rows with "Đội: {team}" (`player-results-table.tsx` + 34a profile query).
- Q8 shared `.chip` extraction in `global.css` (checklist Q1): default local copy.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
