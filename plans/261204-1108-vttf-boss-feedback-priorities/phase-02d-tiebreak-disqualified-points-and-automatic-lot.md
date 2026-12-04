# Phase 02d — Tie-break: disqualified-loss points and automatic draw of lots (Group V2-A)

**Status: pending** · **Priority P1** · **Effort ~1.5 d** · **Schema migration: YES** (additive: `GroupScoringRule.pointsDisqualifiedLoss INT NULL` + CHECK, `GroupScoringRule.autoDrawLots BOOLEAN NOT NULL DEFAULT false`, `GroupStanding.byLot BOOLEAN NOT NULL DEFAULT false`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-02d-tiebreak-disqualified-points-and-automatic-lot.md`
Blocked by: V0 + V1 gate. Parallel with 02a (file-disjoint). Migration order in V2-A: 02a, **then 02d**. The client step (5c) waits for 02a's i18n keys (`groups.lotMark`, `groups.lotNote`).

## Context Links
- Rules: W = 2, L = 1, walkover/disqualified = 0; last criterion "bốc thăm" (PDF). Gap analysis A8: disqualified counts 1 (same as unfinished); final lot is manual.
- Engine: `packages/competition-engine/src/group-match-scoring.ts:80-91` (`loserPoints`), `group-standings-calculator.ts:75-135` (blocks → `needsManualTiebreak`), `tiebreak-resolvers.ts:88-97` (`DRAW_OF_LOTS` stops resolution; W8 37a switched it to `compareContestedRatio`), `seeded-random.ts`, `best-placed-ranking.ts` (precedent: lot key = group draw `randomSeed` + `:best-placed`).
- API: `apps/api/src/modules/groups/group-standings.service.ts:54-125`, `apps/api/src/modules/group-scoring-rules/{group-scoring-rule-dtos.ts,group-scoring-rules.service.ts:20 (LOCKED_FIELDS)}`, `apps/api/src/modules/public-competition/public-groups.query.ts:45,82`, `apps/api/src/modules/groups/group-view.service.ts:11` (`standings: true`).
- Admin: `apps/admin/src/resources/group-scoring-rules/group-scoring-rule-form.tsx`, `apps/admin/src/pages/event-hub/{group-standings-columns.tsx,draw-types.ts:112}`. Client: `apps/client/src/components/groups/{group-standings.tsx,standings-row-cells.tsx}`.
- Seed: `packages/db/prisma/seed/seed-config-defaults.ts:34-56` (idempotent by name; existing rows never changed). Lock rules: `docs/draws-and-groups.md` "Khóa luật sau bốc thăm".

## Overview
Two rule-level switches on `GroupScoringRule`: a separate loss value for `DISQUALIFIED` (null = today: same as unfinished) and `autoDrawLots` (false = today: admin orders the tie by hand). With lots on, a block still tied after every criterion in a **finished** group is ordered by a seeded lot, marked `byLot` on the standing row, audited once, and shown to admin and public.

## Key Insights
- `{...rule, tiebreakers}` in `group-standings.service.ts:85` already spreads every Prisma column into the engine input → the engine only needs the optional fields.
- Lot key must be reproducible and not guessable by the public: `${groupDraw.randomSeed}:lot:${group.code}:${firstPosition}:${sortedBlockIds}` (same secrecy model as best-placed lots).
- Lots only when the group is complete (all non-voided matches OFFICIAL) **and** `DRAW_OF_LOTS` is in the rule's criteria: unfinished groups keep today's provisional shared rank, and rules without the criterion keep manual ordering.
- A valid manual order still wins over the lot (admin override, already audited by `PATCH /groups/:id/manual-ranks`).
- With lots, `place-group-qualifiers` no longer stops at `MANUAL_TIEBREAK_PENDING` for those blocks (qualified flags compute normally).

## Requirements
```prisma
// tournament-catalog.prisma, GroupScoringRule:
// Loser's points for DISQUALIFIED; null = same as pointsUnfinishedLoss (behaviour before V2).
pointsDisqualifiedLoss Int?
// Order a tie that no criterion separates by a seeded lot (needs DRAW_OF_LOTS in tiebreakers); false = admin orders by hand.
autoDrawLots           Boolean @default(false)
// groups-and-standings.prisma, GroupStanding:
// Rank decided by the automatic lot (autoDrawLots).
byLot                  Boolean @default(false)
```
SQL extra: `ALTER TABLE "GroupScoringRule" ADD CONSTRAINT "GroupScoringRule_pointsDisqualifiedLoss_check" CHECK ("pointsDisqualifiedLoss" IS NULL OR "pointsDisqualifiedLoss" BETWEEN 0 AND 100);` — and verify the generated SQL has **no** `DROP INDEX` for `GroupScoringRule_single_default` (code-standards warning).
Engine (exact): `GroupScoringRuleInput` + `pointsDisqualifiedLoss?: number | null; autoDrawLots?: boolean`; `GroupStandingsInput` + `lotKey?: string`; `GroupStandingRow` + `byLot: boolean`; new `group-lot-draw.ts` `export function drawLots(block: readonly string[], key: string): string[]` (= `createRng(key).shuffle([...block].sort())`).
API/contracts: rule DTO fields (`pointsDisqualifiedLoss: points.nullable().optional()`, `autoDrawLots: z.boolean().optional()`), 422 `fields.autoDrawLots` "Thêm tiêu chí “Bốc thăm” vào danh sách tiêu chí trước" when on without `DRAW_OF_LOTS`; both added to `LOCKED_FIELDS` (409 `GROUP_SCORING_RULE_LOCKED` once used); `PublicGroupStandingRow.byLot: boolean` (`packages/shared/src/public-competition-contract.ts`); admin standing row `byLot`. Audit action `group.autoLot` (label pre-created by 02a).

## Architecture
```
match confirm / recompute → GroupStandingsService.compute(tx, groupId)
   rule (+pointsDisqualifiedLoss, autoDrawLots) + lotKey = `${draw.randomSeed}:lot:${group.code}`
   → calculateGroupStandings: scoreMatch(DISQUALIFIED → pointsDisqualifiedLoss ?? pointsUnfinishedLoss)
      blocks = resolveTie(...); block > 1 && !manual && complete && autoDrawLots && criteria ∋ DRAW_OF_LOTS
        → order = drawLots(block, `${lotKey}:${firstPosition}:${sortedIds}`); ranks consecutive; byLot = true
   → recompute(): previous rows (rank, byLot) vs new; persist byLot; audit group.autoLot only when the lot outcome changed
   → admin group view (standings: true) · public groups query (byLot) · place-group-qualifiers (qualified as usual)
```

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| `GroupScoringRule.pointsDisqualifiedLoss` | `null` (= unfinished-loss points, today) | `scoreMatch` via `group-standings.service.ts` | `0` → ITTF/VN disqualified scoring |
| `GroupScoringRule.autoDrawLots` | `false` (= manual tiebreak, today) | `calculateGroupStandings` | seeded lot + `byLot` + audit |
Existing rules are never updated by code or seed; BTC opts in per rule (or picks the new seeded rule) **before** the draw (rules lock afterwards).

## Related Code Files
- **Create:** `packages/competition-engine/src/{group-lot-draw.ts,group-lot-draw.test.ts,group-standings-lots.test.ts}`; `packages/db/prisma/migrations/<ts>_add_group_rule_dq_points_and_lots/migration.sql`; `apps/api/test/group-tiebreak-lots.e2e-spec.ts`; `apps/admin/test/browser/{group-rule-lots.browser.mjs,group-rule-lots.fixture.tsx,group-rule-lots.html}`; `apps/client/tests/unit/group-standings-lot.test.ts`
- **Modify:** DB `packages/db/prisma/schema/{tournament-catalog,groups-and-standings}.prisma`, `packages/db/prisma/seed/seed-config-defaults.ts`; engine `packages/competition-engine/src/{group-match-scoring.ts,group-match-scoring.test.ts,group-standings-calculator.ts,index.ts}`; shared `packages/shared/src/public-competition-contract.ts`; API `apps/api/src/modules/groups/group-standings.service.ts`, `apps/api/src/modules/group-scoring-rules/{group-scoring-rule-dtos.ts,group-scoring-rules.service.ts}`, `apps/api/src/modules/public-competition/public-groups.query.ts`; admin `apps/admin/src/resources/group-scoring-rules/group-scoring-rule-form.tsx`, `apps/admin/src/pages/event-hub/{group-standings-columns.tsx,draw-types.ts}`; client `apps/client/src/components/groups/{group-standings.tsx,standings-row-cells.tsx}`
- **Delete:** none
- **Must not touch:** `tiebreak-resolvers.ts`, `best-placed-*.ts` (W8 37a semantics), draw/allocation files (02b/02c), `players-and-entries.prisma`/`teams.prisma` (02a), `apps/admin/src/resources/audit-logs/audit-log-labels.ts` and `apps/client/src/i18n/*` (02a owns), `docs/**`.

## Implementation Steps
1. **Schema + migration** (after 02a's migration is committed): add the three columns with comments; `--create-only --name add_group_rule_dq_points_and_lots`; inspect SQL (only `ADD COLUMN` ×3; no `DROP INDEX`); append the CHECK and the rollback block.
2. **Engine:** `group-match-scoring.ts` loser points: `resultType === 'DISQUALIFIED' && rule.pointsDisqualifiedLoss != null ? rule.pointsDisqualifiedLoss : <current expression>`. `group-lot-draw.ts`. `group-standings-calculator.ts`: `emptyRow` `byLot: false`; in the block loop, when `!manual && block.length > 1 && complete && rule.autoDrawLots && rule.tiebreakers.includes('DRAW_OF_LOTS') && lotKey` use `drawLots` order, ranks `firstPosition + i`, `needsManualTiebreak = false`, `byLot = true`. Note: `complete` is computed before the loop today (line 105) — keep it there. Calculator stays < 200 lines. Export `drawLots` in `index.ts`.
3. **API:** DTO + `LOCKED_FIELDS` + create/update refine (`autoDrawLots` needs `DRAW_OF_LOTS`, checked against the merged row on PATCH). `group-standings.service.ts`: include `draw.randomSeed` and `group.code`; pass `lotKey`; `standings` select adds `rank, byLot`; `recompute` writes `byLot` and, when the set of `byLot` rows or their ranks differ from before, records `group.autoLot` `{ drawId, groupCode, lots: [{ entryIds (ordered), fromRank }] }` (no raw seed) in the same tx — inject `AuditService` (global module). `public-groups.query.ts` selects/maps `byLot`.
4. **Seed guidance:** `seed-config-defaults.ts` adds `ITTF_GROUP_SCORING_RULE` = `{ ...GROUP_SCORING_RULE, name: 'ITTF/VN: thắng 2 – thua 1 – bỏ cuộc/truất quyền 0, tự bốc thăm', nameEn: 'ITTF/VN: win 2 – loss 1 – walkover/DQ 0, automatic lot', pointsDisqualifiedLoss: 0, autoDrawLots: true, isDefault: false }`, created only when missing by name (existing rules, including the default, untouched). Deploy note for docs-manager: "BTC chọn luật ITTF/VN cho nội dung trước khi bốc thăm".
5. **Admin** — first `ui-consistency:finding-patterns` (rule form numeric/switch fields with locked state, standings tags). Rule form: InputNumber "Điểm khi bị truất quyền" (allowClear, placeholder "Như trận bỏ dở", extra "Để trống: tính như trận bỏ dở. Luật ITTF/VN: 0."); Switch "Tự bốc thăm khi vẫn hòa" (extra "Bảng đã đấu xong mà các VĐV vẫn bằng nhau ở mọi tiêu chí thì hệ thống bốc thăm và ghi nhật ký. Cần tiêu chí “Bốc thăm” trong danh sách."); both disabled under `rulesLocked` like the other scoring fields. `group-standings-columns.tsx`: Tag "Bốc thăm" after the rank when `byLot` (Tooltip "Xếp bằng bốc thăm tự động"); `draw-types.ts` row `byLot?: boolean`. Last: `ui-consistency:verifying`.
5c. **Client** (after 02a's i18n keys exist): rank cell shows `t.lotMark` badge when `row.byLot`; table footnote `t.lotNote` when any row has it (style as `best-placed-standings.tsx` notes).

## Todo List
- [ ] migration + rollback rehearsed · [ ] DQ points engine · [ ] auto lot engine · [ ] API persist/audit/DTO/locks · [ ] seed rule · [ ] admin form + tag (finding-patterns → verifying) · [ ] client mark

## Success Criteria
- **F** `group-match-scoring.test.ts`: DQ with `pointsDisqualifiedLoss: 0` → loser 0; `null`/absent → `pointsUnfinishedLoss` (unchanged numbers for every existing fixture).
- **F** `group-lot-draw.test.ts`: same key → same order; input order irrelevant; different key changes order for some seed in a sweep.
- **F** `group-standings-lots.test.ts`: 3-way unbreakable tie in a complete group → ranks 1/2/3, `byLot` true, no manual flag, `qualified` set for advance 2; incomplete group → today's shared rank + manual flag; rule without `DRAW_OF_LOTS` → manual; valid manual ranks beat the lot; `autoDrawLots` false → identical rows to HEAD for the existing calculator fixtures.
- **F** `group-tiebreak-lots.e2e-spec.ts`: DTO accepts/validates (422 without criterion); `GROUP_SCORING_RULE_LOCKED` for both fields once used; confirming the last match writes `byLot` + exactly one `group.autoLot` audit (re-run recompute → no new audit); `place-group-qualifiers` succeeds instead of `MANUAL_TIEBREAK_PENDING`; DISQUALIFIED group match scores 0 with rule 0 and 1 with null; admin group view and public groups return `byLot`; team-tie group (rubbers) unaffected.
- **F** browser `group-rule-lots.browser.mjs` (mocked): form sends `pointsDisqualifiedLoss: 0`, `autoDrawLots: true`; locked state disables; standings Tag "Bốc thăm". **F** client `group-standings-lot.test.ts`.
- Regression: engine suite (`group-standings-*`, `tiebreak-*`, `best-placed-*`), `match-group-lifecycle.e2e-spec.ts`, `group-standings-concurrency.e2e-spec.ts`, `group-standings-revalidation.e2e-spec.ts`, `team-tie-standings.e2e-spec.ts`, `public-groups-entries.e2e-spec.ts`; W8 `scripts/check-group-standings-drift.mjs` read-only run on the `_test` DB shows no drift for rules with switches off.
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/competition-engine test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run test/group-tiebreak-lots.e2e-spec.ts test/match-group-lifecycle.e2e-spec.ts test/group-standings-concurrency.e2e-spec.ts test/group-standings-revalidation.e2e-spec.ts test/team-tie-standings.e2e-spec.ts test/public-groups-entries.e2e-spec.ts
pnpm --filter @kamito/admin test && pnpm --filter @kamito/client test && node --test --test-concurrency=1 apps/admin/test/browser/group-rule-lots.browser.mjs
node scripts/check-group-standings-drift.mjs
```

## Rollback SQL (comment block; rehearse `BEGIN … ROLLBACK` + once `COMMIT` and re-deploy on `_test`)
```sql
ALTER TABLE "GroupScoringRule" DROP CONSTRAINT "GroupScoringRule_pointsDisqualifiedLoss_check";
ALTER TABLE "GroupScoringRule" DROP COLUMN "pointsDisqualifiedLoss"; ALTER TABLE "GroupScoringRule" DROP COLUMN "autoDrawLots";
ALTER TABLE "GroupStanding" DROP COLUMN "byLot";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_group_rule_dq_points_and_lots';
```
After code rollback, recompute affected groups: lot-decided blocks return to "needs manual tiebreak" (audit `group.autoLot` keeps the lot order so BTC can re-enter it as manual ranks). Keep the seeded ITTF rule row (harmless to old code).

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Lot result flips after a score amend (new block) | M×M | Expected (new tie); audited each time it changes; W5 freeze (`AMEND_CHANGES_PLACED_RANKS`) still guards placed groups |
| Audit spam on every recompute | M×L | Audit only when lot outcome differs from stored rows |
| `_single_default` partial index dropped by generated SQL | L×H | Inspect SQL (step 1); test default rule uniqueness in e2e |
| Seed key leak lets someone predict lots | L×M | `randomSeed` only returned to `tournaments.update`; audit stores no seed |

## Security Considerations
- No new routes or permissions. Public sees only `byLot` (boolean), never the key. Audit entry readable with the existing audit permission.

## Next Steps
- V5a can show the lot order in the draw visualiser. Docs: `draws-and-groups.md` (tie-break + lot), `match-results.md` (DISQUALIFIED scoring).

## Unresolved questions
- ITTF/VN seeded rule keeps `pointsUnfinishedLoss: 1` (retired = 1 point) as today's default; if BTC reads the PDF as "retired = 0" too, set it to 0 in the seed (data only).
- Should team ties use the same DQ value? Yes by design (tie-level `DISQUALIFIED` goes through `scoreMatch`); rubbers never carry DISQUALIFIED.

## Lead decisions (Session 2 — override defaults above where they differ)
- The seeded "ITTF/VN" rule uses **pointsUnfinishedLoss = 0 and pointsDisqualifiedLoss = 0** (PDF V.1, ITTF 3.7.5.1). Existing and default rules untouched.
See [decisions](decisions.md).
