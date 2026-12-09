# Phase 34a — Public API: team sides, tie detail, team page, team standings (Group Y)

**Status: completed** (a26b465) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-34a-public-team-sides-tie-detail-and-team-page-api.md`
Blocked by: 31a (X). Parallel with: 31b, 32a. Reads team tables directly (rubbers/line-ups seeded with 31a fixtures); does not need 32b's write routes.

## Related Code Files
- **Create:** `apps/api/src/modules/public-competition/{public-tie-detail.ts, public-team-page.query.ts}`; `apps/api/test/public-team-events.e2e-spec.ts`
- **Modify:**
  - `apps/api/src/modules/public-competition/{public-bracket.query.ts (:13-19 `PUBLIC_SIDE_SELECT` + team), public-bracket.serializer.ts (:61-67 `toSide`), public-match.serializer.ts (:33-51 tie live score), public-matches.query.ts (:84 detail + tie), public-groups.query.ts (rubbers), public-entries.query.ts (:39-45 team rows), public-live-games.ts (:19 tie totals from rubbers), public-results-strip.query.ts (select), public-competition.controller.ts (team route)}`
  - `apps/api/src/modules/public-events/public-event-detail.query.ts` (155 lines: :90 champions, :138-140 SQL count of teams; keep under 200 — move the team count into the existing SQL)
  - `apps/api/src/modules/revalidation/{cache-tags.ts (177: team page uses event + schedule tags only, no new tag), route-tag-coverage.ts (new route), public-tag-context.ts (:36,:66,:77 team sides → no player slugs)}`
  - tests: `apps/api/test/cache-tags-coverage.e2e-spec.ts`
- **Delete:** none
- **Must not touch:** admin modules (31b/32b), packages (31a), `public-players/**` (Q7: no team rubbers on profiles), client, `docs/**`.

## Context Links
- Decision Q7 A (public scope): `reports/planner-261203-w7-detailing.md`. Checklist Blocking 2/3, (J), (K), (L).
- Public sides resolve players only (`public-bracket.serializer.ts:61-67`); LIVE totals from Game rows (`public-live-games.ts:19`) — a tie has no Game rows.
- Contracts copied from 31a: `PublicSide.team {slug,name,nameEn,club} | null` (team sides: `players: []`), `PublicTieRubber`, `PublicMatchDetail.tie`, `PublicGroupStandingRow.rubbersFor/Against`, `PublicTeamPage`, `RubberState`, `tieScore()`, `rubberPlayerIds()`, `rubberSlots()`, `TEAM_TIE_FORMATS`.

## Overview
Priority P1. Effort ~1.5 d. Every public payload names a team side by its team; the match detail of a tie carries its rubbers (players, games, state) and the two line-ups once the tie has started; a team page lists roster and ties; standings carry rubbers.

## Requirements
- `toSide`: competitor TEAM → `{ seed, quota, players: [], team: { slug, name, nameEn, club } }`; PLAYER/PAIR → `team: null` (31a placeholder replaced).
- Tie card/detail scores: `games1/games2` = stored values when OFFICIAL; while LIVE = `tieScore(rubbers).score1/2` (OFFICIAL rubbers); `games: []` for ties.
- `PublicMatchDetail.tie` (null for non-team): `format`; `rubbers[]` from `TEAM_TIE_FORMATS[format].rubbers` merged with `TeamRubber` rows (missing row = SCHEDULED), `state` from `tieScore(...).states` (NOT_PLAYED when decided); players from `rubberPlayerIds` → `PublicPlayerName` (respecting `isPublicProfile`/public name rules exactly as today's sides: reuse the player select of `PUBLIC_SIDE_SELECT`); `lineups` + rubber players **empty/null while the tie is SCHEDULED** (Q7: public once started).
- `GET /public/events/:slug/teams/:teamSlug` → `PublicTeamPage` (404 when the event is unpublished or the team is not in it; members with captain flag in `TeamMember.createdAt` order; ties = the team's matches as `PublicMatchCard`, schedule order). Tags: `event(slug)` + `schedule(slug)` (rubber progress invalidates `schedule` via lifecycle tags; confirm invalidates `event`).
- Groups: `rubbersFor/rubbersAgainst` from `GroupStanding`.
- Entries list (`PublicEntryList.items`) for TEAM sub-events: one `PublicSide` per team (team set, players []).
- Event detail: champion side of a TEAM final via `toSide`; sub-event summary entry count counts teams.
- Route coverage + cache-tag coverage entries for the new route.

## Implementation Steps
1. Select + `toSide` team branch; tie live totals.
2. `public-tie-detail.ts` (one query for rubbers + lineup + players, ≤ 2 queries); wire into detail.
3. Team page query + route + tags; groups/entries/event detail.
4. Tests.

## Tests (F = must fail on HEAD)
- **F** `public-team-events.e2e-spec.ts` (31a fixtures: published TEAM knockout, 2 ties): bracket and match card sides carry `team` and `players: []`; SCHEDULED tie detail → `tie.rubbers` 5 SCHEDULED with no players, `lineups: null`; after seeding line-ups + 3 OFFICIAL rubbers for side 1 and the tie OFFICIAL 3–0 → rubbers 4–5 `NOT_PLAYED`, players named per letters (A–X …), private-profile player shown by the same rule as sides; LIVE tie with 1–1 rubbers → card `games1/games2` 1/1; team page lists members (captain flag) and ties, 404 for another event's team; group standings carry rubbers; entries list rows are teams; singles payloads unchanged (`team: null`).
- **F** `cache-tags-coverage.e2e-spec.ts`: new route mapped.
- Regression: `public-bracket`, `public-matches`, `public-groups-entries`, `public-live-game-totals`, `public-results-strip`, `public-events`, `public-card-query-cost`, `public-refresh-wiring`, `public-player-names` e2e.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/public-team-events.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/public-bracket.e2e-spec.ts test/public-matches.e2e-spec.ts test/public-groups-entries.e2e-spec.ts test/public-live-game-totals.e2e-spec.ts test/public-results-strip.e2e-spec.ts test/public-events.e2e-spec.ts test/public-card-query-cost.e2e-spec.ts test/public-refresh-wiring.e2e-spec.ts test/public-player-names.e2e-spec.ts
```

## Todo List
- [ ] F tests red on HEAD · [x] side team branch · [x] tie live totals · [x] tie detail · [x] team page + tags · [x] groups/entries/event detail · [ ] coverage

## Success Criteria
- No public payload prints a roster as a side name; a tie page has everything the client needs in one request; query count per card unchanged (`public-card-query-cost`).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Line-up leaks before the tie starts | L×M | state check in one place (`public-tie-detail.ts`) + F test |
| Extra queries per card for live ties | M×L | rubbers loaded in one batch for LIVE ties of the page |
| `public-event-detail.query.ts` passes 200 lines | M×L | team count folded into the existing SQL; extract if needed |

## Security Considerations
- Public names follow the existing public-name/consent rules; members' birth year, phone, email never selected. Unpublished events 404.

## Next Steps
- Z: 34b renders these payloads.

## Unresolved questions
- Q7 B (rubbers on player profiles): extend `public-player-results-where.ts` with line-up rows + a `team` line; not in this phase.
- Q7 C (rubbers own page/number): not supported by this design.
- Q3 alternative "line-ups public before the tie": drop the SCHEDULED check.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
