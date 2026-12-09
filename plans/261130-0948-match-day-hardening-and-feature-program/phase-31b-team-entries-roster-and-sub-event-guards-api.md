# Phase 31b — API: team entries, roster, team format on sub-events, guards (Group Y)

**Status: completed** (56a1c1e) · **Schema migration: no**

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-31b-team-entries-roster-and-sub-event-guards-api.md`
Blocked by: 31a (X). Parallel with: 32a (engine), 34a (public API) — file-disjoint. API e2e: own `_test` DB via `PHASE_TEST_ENV` or take turns with 34a.

## Related Code Files
- **Create:** `apps/api/src/modules/teams/{teams.module.ts, admin-teams.controller.ts, team-entry.service.ts, team-roster.service.ts, team-view.ts, team-slug.ts}`; `apps/api/test/{team-entries.e2e-spec.ts, team-sub-event-guards.e2e-spec.ts}`
- **Modify:**
  - `apps/api/src/app.module.ts` (TeamsModule)
  - entries: `apps/api/src/modules/entries/{entry-creation.service.ts (refuse TEAM → USE_TEAM_ENTRY), entry-view.ts (:5-21 include team + members, `team` field), entries-query.service.ts (:23-40 search team name), entry-eligibility.service.ts}`
  - `apps/api/src/modules/matches/match-view.ts` (`ENTRY_BRIEF_SELECT` :5-19 + `toEntryBrief` :23-26: team → `players` = roster, `team: {id, slug, name, club}`)
  - sub-events: `apps/api/src/modules/sub-events/{sub-event-dtos.ts, sub-events.service.ts (184 lines: put checks in a new helper), sub-event-rules-lock.ts (:8 + 'teamFormat'), sub-event-items.ts}` + new `sub-events/sub-event-team-rules.ts`
  - draws: `apps/api/src/modules/draws/{draw-params.service.ts (bestPlacedCount refused for TEAM), draw-seed-suggestion.service.ts (:46-74 TEAM → UNAVAILABLE)}`
  - players: `apps/api/src/modules/players/{player-merge.service.ts (re-key TeamMember, TeamTieLineup, Team.captain), player-merge-preview.ts}`
  - event players: `apps/api/src/modules/event-players/{event-player-overview.query.ts (:16-21, :101-107 team members), event-player-search.query.ts (:11)}`
  - registration/import: `apps/api/src/modules/public-account/registrations/registration-submit.service.ts` (:52 refuse TEAM), `apps/api/src/modules/public-account/registrations/registration-context.service.ts` (:37,:70 hide TEAM sub-events), `apps/api/src/modules/imports/import-row-revalidation.ts`, `apps/worker/src/import/entry-row-mapper.ts` (TEAM row → TEAM_IMPORT_UNSUPPORTED)
  - exports: `apps/api/src/modules/exports/entries-export.service.ts` (:68-75 team name + members joined)
  - tests: `apps/api/test/permission-coverage.e2e-spec.ts` (new routes)
- **Delete:** none
- **Must not touch:** `match-results/**`, `matches/{match-query.service,match-result-view}.ts`, `groups/**`, `scheduling/**` (32b); `public-*/**`, `revalidation/**` (34a); packages (31a/32a); admin/client; `docs/**`.

## Context Links
- Decisions Q2 (team + roster), Q5 (no qualifying/best-placed), Q6 (no ranking): `reports/planner-261203-w7-detailing.md`. Checklist (D) row action "Thành viên", Blocking 4.
- Single entry creation point `entry-creation.service.ts:39-49` (`createInTx`); `competitors.ts` gains `createTeamCompetitor` (31a). Ranking list fit `sub-event-ranking-list.ts:7-13`. Registration kind guard `registration-submit.service.ts:52`.
- Contracts copied from 31a: `createTeamEntryBody`, `updateTeamBody`, `addTeamMemberBody`, `setTeamCaptainBody`, `TeamView`, `TeamMemberView`, `TEAM_TIE_FORMATS[code].{minPlayers,maxPlayers}`, `teamTieFormatSchema`, `checkTeamMemberEligibility`, error codes, audit actions `team.update|team.member.add|team.member.remove|team.captain.set`.

## Overview
Priority P1. Effort ~2 d. BTC creates a TEAM sub-event with a tie format, adds teams, fills each roster from player profiles, sets a captain. Every non-team path refuses or skips team sub-events cleanly.

## Requirements
Routes (permission `tournaments.update`, like entries; audit each write):
- `POST /admin/sub-events/:subEventId/team-entries` body `createTeamEntryBody` → 201 `{ data: EntryView }` (Team with unique `slug` from name via `team-slug.ts` + numeric suffix, Competitor TEAM, Entry). Refuses `NOT_A_TEAM_ENTRY` (422) when the sub-event is not TEAM.
- `PATCH /admin/entries/:entryId/team` body `updateTeamBody` → `{ data: EntryView }`; rename updates `Competitor.displayName` in the same tx.
- `POST /admin/entries/:entryId/team-members` body `addTeamMemberBody` → `{ data: TeamView, warnings? }`. Refuse: `TEAM_FULL` (409, members = preset max), `TEAM_MEMBER_TAKEN` (409, player already in another team of the sub-event), `TEAM_MEMBER_NOT_ELIGIBLE` (422 with issues; `overrideReason` accepted like entry eligibility overrides, ADMIN/`tournaments.update` only).
- `DELETE /admin/entries/:entryId/team-members/:playerId` → `{ data: TeamView }`; `TEAM_MEMBER_HAS_PLAYED` (409) when the player is in a line-up slot of a tie that has a started rubber; clears captain if it was them.
- `PUT /admin/entries/:entryId/team-captain` body `setTeamCaptainBody` → `{ data: TeamView }`; captain must be a member, else 422 `VALIDATION_FAILED` with field `playerId`.
- Roster writes lock the entry row (`SELECT … FOR UPDATE` on Entry) so two adds cannot pass `TEAM_FULL` together.
- `EntryView` (`entry-view.ts`): `competitor.type` includes `'TEAM'`; `team: TeamView | null`; `players` = members for TEAM. `TeamMemberView.hasPlayed` from lineup rows of ties with a started rubber.
Sub-event rules (`sub-event-team-rules.ts`, called from create/bulk/update):
- discipline TEAM ⇒ `teamFormat` required (`TEAM_FORMAT_REQUIRED` 422) and `teamFormatSchema`-valid; not TEAM ⇒ `teamFormat` must be null (`TEAM_FORMAT_NOT_ALLOWED`).
- TEAM ⇒ `rankingListId` null (`TEAM_RANKING_NOT_SUPPORTED`), `hasQualifying` false (`TEAM_QUALIFYING_NOT_SUPPORTED`); draw params refuse `bestPlacedCount` (`TEAM_BEST_PLACED_NOT_SUPPORTED`). `hasThirdPlaceMatch` allowed.
- `teamFormat` joins `SUB_EVENT_RULE_FIELDS` (locks once a draw exists, same messages).
- Entry fee: unchanged (per entry = per team).
Other paths:
- `POST /admin/sub-events/:id/entries` (playerIds) on a TEAM sub-event → 422 `USE_TEAM_ENTRY`.
- Online registration: context omits TEAM sub-events; submit refuses `TEAM_REGISTRATION_UNSUPPORTED` (422). Import: TEAM sub-event rows refused `TEAM_IMPORT_UNSUPPORTED` (worker + API revalidation).
- Seed suggestion: TEAM → `UNAVAILABLE` (manual seeds).
- Player merge: TeamMember/TeamTieLineup rows re-keyed to the target (skip duplicates: if both in one team keep one); captain re-pointed; preview counts team memberships.
- Event players: a team member's overview lists the team entry and its ties; search finds members; check-in accepts members (`entriesOfPlayerWhere` + `competitor.team.members.some.playerId`).
- `toEntryBrief`: team side `players` = roster (busy badge on the board, clubs) and `team` brief; `displayName` = team name.

## Implementation Steps
1. Module + controller + services + view; slug helper (normalize like `normalize-person-name`, `-2`… on clash, retry on P2002).
2. Sub-event team rules + rules-lock field + draw-params/seed guards.
3. Refusals in entry creation, registration, import; merge; event players; export; brief.
4. Tests, permission coverage.

## Tests (F = must fail on HEAD)
- **F** `team-entries.e2e-spec.ts`: create team (slug unique, `-2` on same name), add 3 members, captain, rename → displayName; full at preset max → 409; same player into a second team → 409; MEN team + woman → 422 then override accepted; remove member with a started rubber (seeded via 31a fixtures) → 409; concurrent adds at max-1 → exactly one 201; merge two players where one is a member → membership moves; event-player overview of a member lists the team entry; check-in of a member OK; entries export has the team row; RESULTS_OPERATOR → 403 on roster writes.
- **F** `team-sub-event-guards.e2e-spec.ts`: TEAM sub-event without/with bad `teamFormat` → 422; singles with `teamFormat` → 422; TEAM + ranking list / qualifying → 422; group draw with `bestPlacedCount` → 422; `teamFormat` change after a draft draw → `SUB_EVENT_HAS_DRAFT_DRAW`; playerIds entry → `USE_TEAM_ENTRY`; registration context hides TEAM, submit → 422; seed suggestion UNAVAILABLE.
- Regression: `entries.e2e-spec.ts`, `sub-events.e2e-spec.ts`, `draws.e2e-spec.ts`, `draw-formats.e2e-spec.ts`, `player-merge.e2e-spec.ts`, `admin-event-players.e2e-spec.ts`, `public-account-registrations.e2e-spec.ts`, `imports.e2e-spec.ts`, `imports-worker.e2e-spec.ts`, `permission-coverage.e2e-spec.ts`, `ranking-merge-and-seeds.e2e-spec.ts`; worker unit.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/team-entries.e2e-spec.ts test/team-sub-event-guards.e2e-spec.ts test/entries.e2e-spec.ts test/sub-events.e2e-spec.ts test/draws.e2e-spec.ts test/draw-formats.e2e-spec.ts test/player-merge.e2e-spec.ts test/admin-event-players.e2e-spec.ts test/public-account-registrations.e2e-spec.ts test/imports.e2e-spec.ts test/imports-worker.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/ranking-merge-and-seeds.e2e-spec.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker test
```

## Todo List
- [ ] F tests red on HEAD · [x] team routes + view · [x] sub-event rules + lock · [x] refusals (entries, registration, import, best-placed, ranking) · [x] merge · [x] event players / check-in · [x] export + brief · [x] permission coverage

## Success Criteria
- A TEAM sub-event with 4 teams × 3–5 members can be built through the API only; every singles/doubles suite stays green; no team path falls into a PLAYER/PAIR branch silently (`[]` players).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| A PLAYER/PAIR ternary left unhandled shows an empty side | M×M | survey list in the report (§ findings); e2e builds a full team event and reads every admin view touched |
| Race on roster max | L×M | entry row lock |
| Merge leaves a duplicate member | L×M | skip-duplicate rule + test |

## Security Considerations
- Roster writes need `tournaments.update`; lookups of players stay behind `players.list` (existing `PlayerLookupSelect` route). `TeamView` carries no phone/email/birth date (birth year only, as entry views).

## Next Steps
- Z: 33a (admin entries/roster UI) consumes these routes; 32b uses `toEntryBrief` team players for busy warnings.

## Unresolved questions
- Q2 B (online registration by a captain): a new registration path (team name + roster) — a W8+ feature, not this phase.
- Q2 C (limits per sub-event): read `SubEvent.teamMinPlayers/MaxPlayers` before the preset.
- Captain refusal code: `VALIDATION_FAILED` (field `playerId`) chosen; lead may prefer a dedicated code.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
