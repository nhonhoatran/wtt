# Phase 31a — Team schema, kinds, tie formats and contracts (Group X)

**Status: completed** (dfc7aa1) · **Schema migration: YES** (additive: enum values `CompetitorKind.TEAM`, `CompetitorType.TEAM`; tables `Team`, `TeamMember`, `TeamTieLineup`, `TeamRubber`; `Competitor.teamId`; `SubEvent.teamFormat`; `GroupStanding.rubbersFor/rubbersAgainst`; Competitor CHECK widened)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-31a-team-schema-kinds-formats-and-contracts.md`
Blocked by: W6 gate. Runs alone in X: one migration + every shared type/helper the later W7 phases compile against + compile-through.

## Related Code Files
- **Create:** `packages/db/prisma/schema/teams.prisma`; `packages/db/prisma/migrations/<ts>_add_team_events/migration.sql`; `packages/shared/src/{team-tie-formats.ts, team-tie-score.ts, team-contract.ts}` (+ `.test.ts` each); `apps/api/test/support/team-fixtures.ts`; `apps/api/test/team-schema.e2e-spec.ts`
- **Modify:**
  - DB: `packages/db/prisma/schema/{players-and-entries,tournament-catalog,tournament-event,groups-and-standings,draws-and-matches}.prisma` (relations only in the last), `packages/db/src/domain/competitors.ts` (`competitorPlayerIds` TEAM → `[]`, `createTeamCompetitor`), `packages/db/prisma/seed/seed-config-defaults.ts` (MT/WT/XT + "Đồng đội (ITTF)" group rule)
  - shared: `packages/shared/src/{tiebreak-criteria.ts, entry-eligibility.ts (+test), public-bracket-contract.ts, public-competition-contract.ts, public-event-contract.ts, public-account-views.ts, index.ts}`
  - compile-through only: `apps/api/src/modules/public-competition/{public-bracket.serializer.ts (toSide → team: null), public-groups.query.ts (rubbersFor/Against from the row)}`; `apps/worker/src/ranking/load-sub-event-results.ts` (TEAM sub-event → no rows); `apps/client/tests/offline/bracket-print.test.ts`, `apps/client/tests/unit/*.test.ts` fixtures that build `PublicSide` (`team: null`); any other file whose typecheck breaks from the enum widening gets the smallest fix and is named in the phase report (ask the lead before editing a file outside this list)
- **Delete:** none
- **Must not touch:** API services/controllers beyond the compile-through lines (31b/32b/34a), competition-engine (32a), admin `src/**` (33a/33b; admin kind unions are local and stay 2-valued until 33a), client `src/**` (34b), `docs/**`.

## Context Links
- Plan Q1–Q8 + lead decisions: `reports/planner-261203-w7-detailing.md`. UI: `ui-consistency-checklist-w7.md` Blocking 1–3.
- `players-and-entries.prisma:81-99` ("TEAM is added later"); CHECK `Competitor_type_matches_reference` in `migrations/20261112074412_add_players_pairs_competitors/migration.sql:108-111`; `tournament-catalog.prisma:65-68`; `draws-and-matches.prisma` is at 197 lines → new models go in `teams.prisma`.
- Kind unions to widen: `entry-eligibility.ts:5,16,89`, `public-event-contract.ts:78`, `public-account-views.ts:91`. `public-ranking-contract.ts:12` and `ranking-engine/src/types.ts:5` stay SINGLES/DOUBLES (Q6 A).
- `PublicSide` `public-bracket-contract.ts:22-27`; `PublicGroupStandingRow` `public-competition-contract.ts:46-56`, `PublicMatchDetail` `:39-44`.

## Overview
Priority P1. Effort ~2 d. Everything W7 shares: tables, enum values, the four tie-format presets, the pure tie-score helper, admin/public contracts and error codes. No behaviour change for singles/doubles.

## Key Insights
- **A tie is an ordinary `Match`** (team entries on both sides; `games1/games2` = rubbers won). Draws, groups, knockout, 3P, schedule, tables, umpires, reopen, public bracket all work unchanged. **Rubbers are `TeamRubber` rows, not Matches**: 85 `prisma.match.*` query sites in 51 files would otherwise need a `tieId: null` filter (checklist proposal "rubbers own page/number" declined, Q7).
- Rubber players are **derived** from the tie's line-up + the preset (one source of truth): `TeamTieLineup` stores slot → player; `TeamRubber` stores results only.
- PG refuses a new enum value used in the same transaction (55P04) → the widened CHECK compares `"type"::text = 'TEAM'`, never the enum literal.
- A rubber left unplayed after the tie is decided is a **derived** state `NOT_PLAYED` (status SCHEDULED + tie OFFICIAL), not a new `MatchStatus` (checklist Blocking 3).

## Requirements
Schema (exact):
```prisma
enum CompetitorKind { SINGLES DOUBLES TEAM }   enum CompetitorType { PLAYER PAIR TEAM }
model Competitor { /* … */ teamId String? @unique  team Team? @relation(fields: [teamId], references: [id], onDelete: Restrict) }
model SubEvent { /* … */ // TEAM disciplines only: preset code from @kamito/shared TEAM_TIE_FORMATS.
  teamFormat String? }
model GroupStanding { /* … */ rubbersFor Int @default(0)  rubbersAgainst Int @default(0) }
// teams.prisma
model Team { id String @id @default(uuid())  slug String @unique  name String  nameEn String?  club String?
  captainPlayerId String?  captain Player? @relation("TeamCaptain", fields: [captainPlayerId], references: [id], onDelete: SetNull)
  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt  competitor Competitor?  members TeamMember[] }
model TeamMember { teamId String  team Team @relation(fields: [teamId], references: [id], onDelete: Cascade)
  playerId String  player Player @relation(fields: [playerId], references: [id], onDelete: Restrict)
  createdAt DateTime @default(now())  @@id([teamId, playerId])  @@index([playerId]) }
// One row per (tie, side, slot); slots come from the preset (A/B/C, X/Y/Z, D1/D2).
model TeamTieLineup { matchId String  match Match @relation(fields: [matchId], references: [id], onDelete: Cascade)
  side Int  slot String  playerId String  player Player @relation(fields: [playerId], references: [id], onDelete: Restrict)
  @@id([matchId, side, slot])  @@index([playerId]) }
// Results only; players are derived from the line-up. Created by 32b at the first line-up save.
model TeamRubber { id String @id @default(uuid())  matchId String  match Match @relation(fields: [matchId], references: [id], onDelete: Cascade)
  number Int  status MatchStatus @default(SCHEDULED)  resultType ResultType?  winnerSide Int?  games1 Int?  games2 Int?
  games Json @default("[]")  startedAt DateTime?  officialAt DateTime?  officialById String?  updatedAt DateTime @updatedAt
  @@unique([matchId, number]) }
```
SQL additions: drop + re-add `Competitor_type_matches_reference` with a third branch `("type"::text = 'TEAM' AND "teamId" IS NOT NULL AND "playerId" IS NULL AND "pairId" IS NULL)` (and `teamId IS NULL` in the two old branches); CHECKs `TeamTieLineup_side_check` (side IN (1,2)), `TeamRubber_number_check` (number >= 1), `TeamRubber_winner_check` (winnerSide IS NULL OR winnerSide IN (1,2)). No backfill.

Shared (exact names):
```ts
// team-tie-formats.ts
export const TEAM_TIE_FORMAT_CODES = ['FIVE_SINGLES','FOUR_SINGLES_ONE_DOUBLES','DOUBLES_FIRST_FOUR_SINGLES','SINGLES_DOUBLES_SINGLES'] as const;
export type TeamTieFormatCode = (typeof TEAM_TIE_FORMAT_CODES)[number];
export type RubberTemplate = { kind: 'SINGLES'; side1: [string]; side2: [string] } | { kind: 'DOUBLES'; side1: [string, string]; side2: [string, string] };
export interface TeamTieFormat { code; label; labelEn; short; minPlayers; maxPlayers; side1Slots: string[]; side2Slots: string[]; rubbers: RubberTemplate[] }
// FIVE_SINGLES "5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)" 3–5 · slots A,B,C / X,Y,Z
// FOUR_SINGLES_ONE_DOUBLES "4 đơn 1 đôi (A-X, B-Y, đôi, A-Y, B-X)" 2–4 · A,B,D1,D2 / X,Y,D1,D2 (doubles D1+D2, any members)
// DOUBLES_FIRST_FOUR_SINGLES "Đôi trước, 4 đơn (BC-YZ, A-X, C-Z, A-Y, B-X)" 3–4 · A,B,C / X,Y,Z
// SINGLES_DOUBLES_SINGLES "3 trận: đơn, đôi, đơn (A-X, đôi, B-Y)" 2–3 · A,B,D1,D2 / X,Y,D1,D2
export const TEAM_TIE_FORMATS: Record<TeamTieFormatCode, TeamTieFormat>;
export const teamTieFormatSchema = z.enum(TEAM_TIE_FORMAT_CODES);
export function rubberSlots(format, number): { side1: string[]; side2: string[] };
export function rubberPlayerIds(format, lineup: readonly { side: 1|2; slot: string; playerId: string }[], number): { side1: string[] | null; side2: string[] | null }; // null = a slot not set yet
export function slotsUsedBy(format, side, slot): number[]; // rubber numbers that use a slot (line-up lock)
// team-tie-score.ts
export type RubberState = 'SCHEDULED' | 'LIVE' | 'OFFICIAL' | 'NOT_PLAYED';
export const tieMajority = (rubberCount: number) => Math.floor(rubberCount / 2) + 1;
export function tieScore(rubbers: readonly { number: number; status: 'SCHEDULED'|'LIVE'|'OFFICIAL'; winnerSide: number | null }[], rubberCount: number):
  { score1: number; score2: number; decidedSide: 1 | 2 | null; states: Record<number, RubberState>; nextRubber: number | null };
// tiebreak-criteria.ts: + 'RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO'; labels "Tỉ số trận con", "Tỉ số trận con (đối đầu)"
// entry-eligibility.ts: kind union + 'TEAM'; checkTeamMemberEligibility(player, subEvent) = the singles check for one player (MIXED/OPEN: any gender; MEN/WOMEN: that gender; category age)
// team-contract.ts (admin)
createTeamEntryBody { name trim 1..120, nameEn?, club? ≤120 } · updateTeamBody (partial) · addTeamMemberBody { playerId, overrideReason? 3..500 }
setTeamCaptainBody { playerId: string | null } · saveLineupBody { side: 1|2, slots: Record<string,string>, expectedVersion }
saveRubberBody { games: {score1,score2}[] ≤ 7, resultType: 'NORMAL'|'RETIRED'|'WALKOVER' = 'NORMAL', winnerSide?: 1|2|null, confirm: boolean, expectedVersion }
interface TeamMemberView { playerId; fullName; code; birthYear: number|null; gender; club: string|null; isCaptain: boolean; hasPlayed: boolean }
interface TeamView { id; slug; name; nameEn: string|null; club: string|null; captainPlayerId: string|null; members: TeamMemberView[] }
interface RubberView { number; kind: 'SINGLES'|'DOUBLES'; side1Slots: string[]; side2Slots: string[]; side1Players: {id;name}[]; side2Players: {id;name}[];
  state: RubberState; resultType: string|null; winnerSide: 1|2|null; games1: number|null; games2: number|null; games: {score1;score2}[] }
interface TieView { format: TeamTieFormatCode; majority: number; score1; score2; nextRubber: number|null;
  lineup: { side1: Record<string,string>; side2: Record<string,string> }; lockedSlots: { side1: string[]; side2: string[] };
  rosters: { side1: TeamMemberView[]; side2: TeamMemberView[] }; rubbers: RubberView[] }
export const TEAM_ERROR_CODES = ['USE_TEAM_ENTRY','NOT_A_TEAM_ENTRY','TEAM_FORMAT_REQUIRED','TEAM_FORMAT_NOT_ALLOWED','TEAM_RANKING_NOT_SUPPORTED',
  'TEAM_QUALIFYING_NOT_SUPPORTED','TEAM_BEST_PLACED_NOT_SUPPORTED','TEAM_REGISTRATION_UNSUPPORTED','TEAM_IMPORT_UNSUPPORTED','TEAM_FULL',
  'TEAM_MEMBER_TAKEN','TEAM_MEMBER_HAS_PLAYED','TEAM_MEMBER_NOT_ELIGIBLE','LINEUP_INVALID','LINEUP_SLOT_LOCKED','LINEUP_MISSING',
  'RUBBER_OUT_OF_ORDER','TIE_DECIDED','TIE_USE_RUBBERS'] as const;
export const TEAM_AUDIT_ACTIONS = ['team.update','team.member.add','team.member.remove','team.captain.set','match.lineup.save','match.rubber.save','match.rubber.confirm'] as const;
// public
PublicSide.team: { slug: string; name: string; nameEn: string | null; club: string | null } | null   // team sides: players = []
interface PublicTieRubber { number; kind; side1Slots; side2Slots; side1Players: PublicPlayerName[]; side2Players: PublicPlayerName[]; state: RubberState; winnerSide; games1; games2; games: PublicGame[] }
PublicMatchDetail.tie: { format: TeamTieFormatCode; lineups: { side1: {slot; player: PublicPlayerName}[]; side2: … } | null; rubbers: PublicTieRubber[] } | null  // lineups/players null-empty until the tie starts
PublicGroupStandingRow.rubbersFor: number; rubbersAgainst: number
interface PublicTeamPage { team: NonNullable<PublicSide['team']>; subEvent: { code; name; nameEn }; members: (PublicPlayerName & { isCaptain: boolean })[]; ties: PublicMatchCard[] }
```
`competitors.ts`: `createTeamCompetitor(tx, teamId, name)` → `type: 'TEAM', teamId, displayName: name`.
Seed (dev only): disciplines `MT` "Đồng đội nam"/"Men's Teams" MEN, `WT` "Đồng đội nữ"/"Women's Teams" WOMEN, `XT` "Đồng đội nam nữ"/"Mixed Teams" MIXED (order 6–8); group rule "Đồng đội (ITTF)" 2/1/0/0, tiebreakers `[HEAD_TO_HEAD_POINTS, HEAD_TO_HEAD_RUBBER_RATIO, HEAD_TO_HEAD_GAME_RATIO, HEAD_TO_HEAD_POINT_RATIO, DRAW_OF_LOTS]`.

## Implementation Steps
1. Schema + `prisma migrate diff` → migration; hand-add the CHECKs; confirm it only adds (drop/re-add of the one CHECK is the only DDL change on an old object); write the rollback SQL below as a comment block.
2. Shared helpers + contracts + tests; `pnpm --filter @kamito/shared build`.
3. `competitors.ts`, seed; db build.
4. Compile-through: API toSide `team: null`, groups rubbers mapping, worker skip, client fixtures; every package typechecks.
5. `team-fixtures.ts`: `createTeamEntry(prisma, subEventId, name, playerIds)` (Team + members + Competitor + Entry), `teamSubEvent(kit, formatCode)` (event + TEAM discipline + sub-event), `teamTie(kit, …)` (published knockout of 2 teams → the tie Match), `seedLineup(prisma, matchId, side, slots)`, `seedRubber(prisma, matchId, number, data)` — direct Prisma; routes land in 31b/32b.

## Tests (F = must fail on HEAD)
- **F** `team-tie-formats.test.ts`: every preset's rubbers use only its slots; singles slots distinct per side; `rubberPlayerIds` for FIVE_SINGLES rubber 4 = A vs Y; DOUBLES_FIRST rubber 1 = [B,C] vs [Y,Z]; free doubles D1+D2; missing slot → null; `slotsUsedBy`.
- **F** `team-tie-score.test.ts`: 5 rubbers 3–1 → decided side 1, rubber 5 NOT_PLAYED; 2–2 → undecided, nextRubber 5; 3-rubber majority 2; LIVE rubber state.
- **F** `team-contract.test.ts`: bodies (trim, '' name refused, captain null, rubber resultType default, games ≤ 7).
- **F** `entry-eligibility.test.ts`: `checkTeamMemberEligibility` MEN refuses a woman; MIXED/OPEN any; age by category.
- **F** `team-schema.e2e-spec.ts`: TEAM competitor needs `teamId` (CHECK 23514 on PLAYER-with-teamId / TEAM-without); lineup side 3 refused; rubber unique (matchId, number); deleting a tie cascades lineup + rubbers; a member player cannot be deleted (Restrict); `toSide` returns `team: null`.
- Regression: shared/competition/ranking unit, `entries.e2e-spec.ts`, `public-bracket.e2e-spec.ts`, `public-groups-entries.e2e-spec.ts`, `ranking-flow.e2e-spec.ts`, client unit + `test:print`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/shared build
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/ranking-engine test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/team-schema.e2e-spec.ts test/entries.e2e-spec.ts test/public-bracket.e2e-spec.ts test/public-groups-entries.e2e-spec.ts test/ranking-flow.e2e-spec.ts
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/worker test
pnpm --filter @kamito/admin typecheck
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:print
```

## Rollback SQL (sketch; docs-manager copies it to `architecture-data-and-media.md` "Migration W7")
```sql
-- 0. Code rollback is safe only while no TEAM discipline/competitor exists (old Prisma client cannot read the values,
--    old tiebreakersSchema refuses the rubber criteria). Otherwise first, after BTC confirms (TEAM_SUBS = sub-events of TEAM disciplines):
DELETE FROM "Draw" WHERE "subEventId" IN (TEAM_SUBS);   -- cascades rounds/groups/matches/line-ups/rubbers
DELETE FROM "Match" WHERE "subEventId" IN (TEAM_SUBS);
DELETE FROM "Entry" WHERE "subEventId" IN (TEAM_SUBS) OR "competitorId" IN (SELECT "id" FROM "Competitor" WHERE "type"::text = 'TEAM');
DELETE FROM "SubEvent" WHERE "id" IN (TEAM_SUBS);
DELETE FROM "Competitor" WHERE "type"::text = 'TEAM'; DELETE FROM "Discipline" WHERE "competitorKind"::text = 'TEAM';
UPDATE "GroupScoringRule" SET "tiebreakers" = (… without 'RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO') WHERE "tiebreakers" ?| array[…];
DROP TABLE "TeamRubber"; DROP TABLE "TeamTieLineup"; ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_type_matches_reference";
ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_teamId_fkey"; DROP INDEX "Competitor_teamId_key"; ALTER TABLE "Competitor" DROP COLUMN "teamId";
DROP TABLE "TeamMember"; DROP TABLE "Team";
ALTER TABLE "SubEvent" DROP COLUMN "teamFormat"; ALTER TABLE "GroupStanding" DROP COLUMN "rubbersFor", DROP COLUMN "rubbersAgainst";
-- enum swap for CompetitorType (Competitor) and CompetitorKind (Discipline, RankingList, RankingPointsRule): rename _old, create, ALTER COLUMN … USING ::text::, drop _old, as W6;
-- re-create the old Competitor CHECK;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203100000_add_team_events';
```
The exact, one-statement-per-line SQL is the comment block at the end of `migrations/20261203100000_add_team_events/migration.sql` (rehearsed in one transaction with a TEAM sub-event + entry + a rule using the rubber criteria).

## Todo List
- [ ] F tests red on HEAD · [x] schema + migration on `_test` · [x] rollback rehearsed on `_test` (W7 gate, transaction-only) · [x] presets + score helper · [x] contracts · [x] competitors/seed · [x] fixtures · [x] compile-through green

## Success Criteria
- Migration applies and rolls back cleanly on a `_test` DB; all packages typecheck; existing suites unchanged; presets and tie score covered by unit tests.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| New enum value used in the same migration (55P04) | M×M | `::text` in the CHECK; migrate deploy on `_test` first |
| Widened Prisma enum breaks a typed literal somewhere | M×L | typecheck all packages; smallest fix, listed in the report |
| Code rollback after TEAM rows exist | L×H | Step 0 + owner action (deploy note) |

## Security Considerations
- No new routes here. Public `team` view carries no member PII (names/clubs only, like `PublicPlayerName`).

## Next Steps
- Y: 31b (team entries API) ‖ 32a (engine) ‖ 34a (public API). Then Z, AA.

## Unresolved questions
- Q1 B (custom order editor): `SubEvent.teamFormat` becomes a JSON template + a validator; presets stay as starting points. Q1 C (one preset): keep only FIVE_SINGLES.
- Q2 C (roster limits per sub-event): add `SubEvent.teamMinPlayers/teamMaxPlayers Int?` overriding the preset.
- Q5 B (rubbers counted as "ván"): drop `rubbersFor/Against` and the two criteria; the 32b loader maps rubbers into games.
- Q7 C (rubbers as Matches): this design does not hold; replan 31a/32b.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W7: `reports/tester-261204-w7-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
