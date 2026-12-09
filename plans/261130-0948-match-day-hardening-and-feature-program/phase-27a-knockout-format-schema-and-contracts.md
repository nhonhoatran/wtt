# Phase 27a — Knockout format schema, contracts and compile-through (Group P)

**Status: completed** (6b141bf) · **Schema migration: YES** (additive: `SubEvent.hasThirdPlaceMatch`, `Draw.bestPlacedCount`, `Match.loserNextMatchId/Side`, enum value `PositionSource.BEST_PLACED`, 3 CHECKs)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-27a-knockout-format-schema-and-contracts.md`
Blocked by: W4 gate (done). Runs alone in P: schema + engine/shared types every later W5 phase compiles against.

## Related Code Files
- **Create:** `packages/db/prisma/migrations/<ts>_add_knockout_formats/migration.sql`; `packages/competition-engine/src/bracket-regions.ts` (+ `.test.ts`)
- **Modify:**
  - DB: `packages/db/prisma/schema/{draws-and-matches,tournament-event}.prisma`
  - engine: `packages/competition-engine/src/{types.ts, round-codes.ts (+ test), reopen-impact.ts (type only: ImpactMatch fields), index.ts (export bracket-regions)}`
  - shared: `packages/shared/src/{public-bracket-contract.ts, public-competition-contract.ts, tournament-settings.ts, index.ts}` + create `packages/shared/src/knockout-round-codes.ts`
  - API compile-through: `apps/api/src/modules/draws/{draw-source-json.ts, draw-persistence.service.ts}`, `apps/api/src/modules/match-results/reopen-impact-loader.ts` (select only), `apps/api/src/modules/public-competition/{public-bracket.serializer.ts (+ test), public-groups.query.ts}`
  - admin compile-through: `apps/admin/src/pages/event-hub/{draw-labels.ts, draw-types.ts}`, `apps/admin/test/draw-labels.test.mjs`
  - client compile-through: `apps/client/src/i18n/{render-bracket-labels.ts, vi.json, en.json}`, `apps/client/tests/unit/render-bracket-labels.test.ts`, `apps/client/tests/offline/bracket-print.test.ts` (fixture field)
- **Delete:** none
- **Must not touch:** placement/derive logic (`group-to-knockout-placement.ts`, `derive-matches.ts`, `bye-allocation.ts`, `draw-preview.ts`), ranking-engine, draws services other than the two above, sub-events module, `docs/**`.

## Context Links
- Audit F14 (`plans/reports/code-reviewer-261130-0924-backend-refactor-audit.md:157-162`); roadmap gap row `docs/development-roadmap.md:157`.
- UI checklist W5 `ui-consistency-checklist-w5.md` Blocking 2 and 3 (no LOSER_OF / best-third source; `describeRoundCode` returns null for new codes), §(D) and §(G) label lines, copy rows D and F/G.
- Code: winner path only `draws-and-matches.prisma:130-133`; `PositionSource` `:42-47`; `toStoredSource` `draw-source-json.ts:8-12`; persistence `nextMatchId` `draw-persistence.service.ts:92-93`; `describeRoundCode` `round-codes.ts:37-51`; `toPublicSource` `public-bracket.serializer.ts:76-82`; reopen select `reopen-impact-loader.ts:12-27`; reopen restore writes `source: ref.type` (`reopen-apply.ts:57`) so a BEST_PLACED ref needs the enum value.

## Overview
Priority P1 for W5. Effort M–L (~2 d). One additive migration and every type the later phases share, plus the small edits that keep API, admin and client compiling and labelling the new shapes. No behaviour change for existing draws.

## Key Insights
- Third-place match = round code `3P` in scope `S1`, numbered after the final; semifinals point at it through the new `loserNextMatchId/Side` (mirror of `nextMatchId/Side`). Its sides wait on `LOSER_OF`.
- Best-placed slot = position source `BEST_PLACED` with `sourceRef {type:'BEST_PLACED', place, index}`; `index` names the slot only (assignment to entries happens at fill time, P28a/P28b). Places 3–4 reuse `GROUP_PLACE` (labels already say "Hạng 3 bảng A").
- `hasThirdPlaceMatch` lives on SubEvent (Q1 A/B). **If Q1 = C** (wizard field): put `hasThirdPlaceMatch Boolean @default(false)` on `Draw` instead; everything else here is unchanged.
- ADD VALUE on an enum works inside a transaction on PG 17 but the value cannot be used in the same migration: do not insert BEST_PLACED rows in it.

## Requirements
Schema (exact):
```prisma
enum PositionSource { ENTRY BYE QUALIFIER GROUP_PLACE BEST_PLACED }
model Draw { /* … */ advancePerGroup Int? // 1..4 (GROUP)
  // GROUP draws: entries of place advancePerGroup+1 that also advance, best across groups first; null/0 = none.
  bestPlacedCount Int? }
model Match { /* … */
  // Semifinals of a draw with a third-place match: where the loser goes.
  loserNextMatchId     String?
  loserNextMatch       Match?  @relation("MatchLoserAdvance", fields: [loserNextMatchId], references: [id], onDelete: SetNull)
  previousLoserMatches Match[] @relation("MatchLoserAdvance")
  loserNextMatchSide   Int?
  @@index([loserNextMatchId]) }
model SubEvent { /* … */ // Knockout adds a match for 3rd place between the semifinal losers.
  hasThirdPlaceMatch Boolean @default(false) }
```
Migration SQL additions beyond `migrate diff`: `CHECK ("bestPlacedCount" IS NULL OR "bestPlacedCount" >= 0)`, `CHECK ("advancePerGroup" IS NULL OR "advancePerGroup" BETWEEN 1 AND 4)` on Draw, `CHECK ("loserNextMatchSide" IS NULL OR "loserNextMatchSide" IN (1,2))` on Match. Strip any `DROP INDEX` of existing partial indexes from the diff.

Engine (`types.ts`, `round-codes.ts`, `reopen-impact.ts`, exact):
```ts
export type PositionSource = 'ENTRY' | 'BYE' | 'QUALIFIER' | 'GROUP_PLACE' | 'BEST_PLACED';
export type PlaceholderRef =
  | { type: 'QUALIFIER'; index: number }
  | { type: 'GROUP_PLACE'; group: string; place: number }
  | { type: 'BEST_PLACED'; place: number; index: number };
export type SideSource = PlaceholderRef
  | { type: 'WINNER_OF'; scopeKey: string; roundNumber: number; orderInRound: number }
  | { type: 'LOSER_OF'; scopeKey: string; roundNumber: number; orderInRound: number };
export interface MatchData { /* … */ next?: MatchTarget; /** Semifinal of a draw with a third-place match. */ loserNext?: MatchTarget }
// packages/shared/src/knockout-round-codes.ts (shared so ranking-engine, API, admin and client use one constant)
export const THIRD_PLACE_ROUND_CODE = '3P';
// round-codes.ts imports it: RoundCodeInfo |= { kind: 'THIRD_PLACE' }; describeRoundCode('3P') → { kind: 'THIRD_PLACE' }
// ImpactMatch += loserNextMatchId: string | null; loserNextMatchSide: number | null   (logic: P29a)
// bracket-regions.ts (pure; used by P27b placement tests and P28a slot exchange — one rule set, DRY)
export function halfOf(position: number, size: number): 1 | 2;
export function quarterOf(position: number, size: number): 1 | 2 | 3 | 4; // size 2 → half index
export function firstRoundPartner(position: number): number;               // = partnerPosition
/** Positions seed `seed` may take under seedPositions' pattern (1 → [1], 2 → [size], 3–4 → [size/2, size/2+1], 5–8 → quarter boundaries…). */
export function seedTierPositions(size: number, seed: number): number[];
export interface GroupLayoutIssues { seeding: number; halves: number; firstRound: number; quarters: number }
/**
 * Counts rule breaks of a group-fed knockout. A slot belongs to group g when its sourceRef is GROUP_PLACE g (placeholder or
 * filled), or when `bestGroups` maps its position to g. Rules: place 1 of group i (table order) on seedTierPositions(size, i+1);
 * place 2 in the half opposite place 1; place 3 in the half of place 2; place 4 in the half of place 1 (halves);
 * no first-round match between two slots of one group (firstRound); no two slots of one group in one quarter when size ≥ 8 (quarters).
 */
export function groupLayoutIssues(positions: readonly BracketPositionData[], size: number, groupCodes: readonly string[], bestGroups?: ReadonlyMap<number, string>): GroupLayoutIssues;
```
Shared (exact):
```ts
// public-bracket-contract.ts
PublicSideSource |= { type: 'LOSER_OF'; matchNo: number } | { type: 'BEST_PLACED'; place: number; index: number };
interface PublicBracketSection { section: number; rounds: PublicBracketRound[]; /** The 3P round, kept out of `rounds`. */ thirdPlace: PublicBracketRound | null }
// public-competition-contract.ts
export interface PublicBestPlacedRow { rank: number; group: string; side: PublicSide; played: number; won: number; lost: number;
  matchPoints: number; gamesFor: number; gamesAgainst: number; qualified: boolean; byLot: boolean }
export interface PublicBestPlaced { place: number; slots: number; final: boolean; rows: PublicBestPlacedRow[] }
interface PublicGroups { /* … */ bestPlaced: PublicBestPlaced | null }
// tournament-settings.ts draw.defaultAdvancePerGroup: max 4, description "Từ 1 (nhất bảng) đến 4 (nhất đến hạng 4)."
```
Compile-through behaviour:
- `toStoredSource`: `LOSER_OF` → `{ type: 'LOSER_OF', matchNo }` like WINNER_OF; persistence writes `loserNextMatchId/Side` from `m.loserNext` (same scope lookup as `next`).
- `toPublicSource` copies `LOSER_OF {matchNo}` and `BEST_PLACED {place,index}` (integers only); serializer emits `thirdPlace: null` (split by P29c); `public-groups.query` emits `bestPlaced: null` (filled by P28b).
- Loader `MATCH_SELECT` adds `loserNextMatchId`, `loserNextMatchSide`.
- Admin `roundTitle`: THIRD_PLACE → "Tranh hạng Ba" (checklist D; **if Q8 picks "Tranh hạng 3"**, use that); `sideSourceLabel`: LOSER_OF → "Thua #{n}", BEST_PLACED → `${place === 2 ? 'Nhì bảng' : `Hạng ${place}`} tốt nhất #${index}`; admin `PositionSource` / `SideSource` unions extended.
- Client `roundLabel` THIRD_PLACE → `t.rounds.THIRD`; `sideSourceLabel` → `t.source.LOSER_OF` / `BEST_PLACED_2` / `BEST_PLACED_N`. Keys: vi `rounds.THIRD` "Tranh hạng Ba", `source.LOSER_OF` "Thua trận #{matchNo}", `source.BEST_PLACED_2` "Nhì bảng tốt nhất #{index}", `source.BEST_PLACED_N` "Hạng {place} tốt nhất #{index}"; en "Third-place match", "Loser of match {matchNo}", "Best runner-up #{index}", "Best place-{place} #{index}".
Non-functional: files < 200 lines; no runtime behaviour change for existing draws; additive migration only.

## Architecture
Data flow after this phase: Prisma rows ↔ engine `BracketPositionData`/`MatchData` (new union members pass through untouched) → stored JSON sources → public serializer whitelist → client/admin label helpers. No producer of the new shapes exists yet (P27b/P28a/P29a create them).

## Implementation Steps
1. Schema + `prisma migrate diff` → hand-add CHECKs, strip partial-index drops; print target, refuse non-`_test`, `migrate deploy`; `pnpm --filter @kamito/db build`.
2. Engine types, round code, `bracket-regions.ts` + tests; `ImpactMatch` fields; engine build.
3. Shared contracts + setting; shared build.
4. API compile-through (source JSON, persistence, loader select, serializer/groups null fields) + serializer unit test.
5. Admin labels/types + test; client labels, dictionaries, unit test, print fixture `thirdPlace: null`.
6. Typecheck all packages and apps.

## Tests (F = must fail on HEAD)
- Engine: **F** `describeRoundCode('3P')` → `{kind:'THIRD_PLACE'}`; `'3P'` stays distinct from `QF-n`/`R…`; **F** `halfOf`/`quarterOf` for sizes 2, 4, 8, 16 (position 1 and size are edges); **F** `seedTierPositions` agrees with `seedPositions` for 200 seeded runs (every seed lands in its tier list); **F** `groupLayoutIssues` = all zero for today's `placeGroupsInKnockout` output (N = 1, 2; G = 1..8) and counts a hand-made 1st/2nd same-half layout and a same-group first-round pair.
- API unit: **F** `toPublicSource` copies LOSER_OF / BEST_PLACED and drops `{type:'LOSER_OF', matchNo:'3'}`, `{type:'BEST_PLACED', place:3}`.
- Admin `draw-labels.test.mjs`: **F** "Tranh hạng Ba", "Thua #12", "Hạng 3 tốt nhất #1", "Nhì bảng tốt nhất #2".
- Client `render-bracket-labels.test.ts`: **F** vi/en THIRD + LOSER_OF + BEST_PLACED labels.
- Migration: applies on `_test`; `\d "Match"` shows the FK, index, CHECK; existing suites still green: `draws`, `match-reopen`, `public-bracket`, `public-groups-entries`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/db build
pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/competition-engine typecheck && pnpm --filter @kamito/competition-engine build
pnpm --filter @kamito/shared test && pnpm --filter @kamito/shared build
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/public-competition/public-bracket.serializer.test.ts test/draws.e2e-spec.ts test/public-bracket.e2e-spec.ts test/public-groups-entries.e2e-spec.ts test/match-reopen.e2e-spec.ts
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test
pnpm --filter @kamito/client typecheck && pnpm --filter @kamito/client lint && pnpm --filter @kamito/client test && pnpm --filter @kamito/client test:print
pnpm --filter @kamito/worker typecheck && pnpm --filter @kamito/ranking-engine typecheck
```

## Todo List
- [x] F tests red on HEAD · [x] schema + migration on `_test` · [x] engine types + regions · [x] shared contracts · [x] API/admin/client compile-through · [x] all typechecks green

## Success Criteria
- Migration applies and rolls back cleanly on a `_test` DB (rollback SQL below); every package and app typechecks; the new labels render in both apps; existing draw/reopen/public suites unchanged.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Enum value rollback needs a type swap | M×M | Rollback SQL below; only after confirming no BEST_PLACED rows |
| Old code after rollback reads `3P` rounds as a last round | L×H | Roll back code only before any sub-event uses the new formats (deploy note) |
| Required `thirdPlace`/`bestPlaced` break fixtures | M×L | This phase owns the fixture edits listed above |

Rollback SQL sketch (rehearse on `_test`): `ALTER TABLE "Match" DROP COLUMN "loserNextMatchSide", DROP COLUMN "loserNextMatchId"; ALTER TABLE "Draw" DROP CONSTRAINT "Draw_advancePerGroup_check", DROP CONSTRAINT "Draw_bestPlacedCount_check", DROP COLUMN "bestPlacedCount"; ALTER TABLE "SubEvent" DROP COLUMN "hasThirdPlaceMatch";` then, if `SELECT count(*) FROM "BracketPosition" WHERE source='BEST_PLACED'` is 0: rename the type, `CREATE TYPE "PositionSource" AS ENUM ('ENTRY','BYE','QUALIFIER','GROUP_PLACE')`, `ALTER TABLE "BracketPosition" ALTER COLUMN source TYPE "PositionSource" USING source::text::"PositionSource"`, drop the old type; delete the `_prisma_migrations` row.

## Security Considerations
- `toPublicSource` stays a whitelist (integers/strings checked); no new public field carries entry ids.

## Next Steps
- Group Q: P27b, P28a, P29a (engine). Docs (after P): `draws-and-groups.md` (schema, rollback SQL), `architecture-data-and-media.md` migration list.

## Unresolved questions
- Q1 (home of the switch) only moves the column (SubEvent vs Draw); Q8 wording may change "Tranh hạng Ba".

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
