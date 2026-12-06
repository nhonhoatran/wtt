# Phase 02b — Group draw: snake, tier lottery and unit separation (Group V2-B)

**Status: merged into main (9be245e, 2026-12-06)** · **Priority P1** · **Effort ~2.5 d** · **Schema migration: YES** (additive: enum `GroupSeedingMode`; `Draw.groupSeedingMode` NOT NULL DEFAULT `'POT_ORDER'`, `Draw.separateByUnit` NOT NULL DEFAULT false)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-02b-group-draw-snake-tier-lottery-and-unit-separation.md`
Blocked by: 02a (Entry.unitId, `draws.prisma`). Parallel with 02e (file-disjoint). Migration order inside V2-B: **02b first**, then 02e.

## Context Links
- Rules (ITTF/VN summary in the V2 brief): snake seeding; seeds of one tier (3–4, 5–8, 9–16…) drawn at random into that tier's groups; no two entries of one unit in a group unless the unit has more entries than groups (spread first).
- Engine: `packages/competition-engine/src/group-allocation.ts:42-54` (pot 1 fixed A..G, later pots `rng.shuffle`), `seeded-random.ts` (cyrb128+sfc32; `shuffle` of length 1 draws nothing), `draw-preview.ts`, `types.ts` (`DrawEntry`, `DrawParamsError` + W8 `details`), `bracket-size.ts` `splitEvenly`, `group-placement-golden.test.ts` (golden pattern).
- API: `apps/api/src/modules/draws/{draw-dtos.ts:8-16,draw-params.service.ts (125 lines),draw-planner.ts:36-72,draw-generation.service.ts:42-80,draw-view.ts}`, `apps/api/src/modules/matches/match-view.ts:5` (`ENTRY_BRIEF_SELECT`).
- Admin: `apps/admin/src/pages/event-hub/{draw-params-step.tsx,draw-wizard.tsx (175 lines),use-draw-preview.ts,draw-types.ts (174 lines),same-club-groups.ts,draw-panel.tsx:109}`, `apps/admin/src/api/write-warnings.ts`.
- Decision history: `docs/draws-and-groups.md:3,453` (G1b "không tránh CLB" stays the default).

## Overview
Two per-draw switches on GROUP draws. `groupSeedingMode = SNAKE` places seeded entries by the snake with a tier lottery; `separateByUnit = true` spreads entries of one `Entry.unitId` over groups with the fewest forced collisions. Both off = byte-identical draws for the same `randomSeed` (golden test).

## Key Insights
- Determinism: the old path must make exactly the same `rng` calls → new modes branch **before** any rng use; `allocateGroups` old body is untouched.
- Tiers are by **seed rank** (1-based order of seeded entries), not seed value, so gaps in seed numbers never break tiers.
- Seeds never leave their tier's target groups; unit separation only chooses *which* tier member goes to *which* tier target, and where unseeded entries go. That keeps seeding priority over unit separation.
- Entries with `unitId = null` never collide (no unit, no constraint).
- The minimal forced collisions are known up front: `floor = Σ_u max(0, n_u − G)` (entries without a unit excluded) → preview can warn before drawing.

## Requirements
Engine (exact):
```ts
// types.ts
export interface DrawEntry { id; seed?; pointsAtEntry?; /** Unit registered for the sub-event; null = none. */ unitId?: string | null }
export type GroupSeedingMode = 'POT_ORDER' | 'SNAKE';
// group-allocation.ts
export function allocateGroups(params: { entries; groupCount; rng; mode?: GroupSeedingMode; separateByUnit?: boolean }): GroupAllocation[];
// unit-spread.ts (new)
export function countUnitCollisions(groups: readonly GroupAllocation[], unitOf: (entryId: string) => string | null | undefined): number;
export function unitCollisionFloor(unitIds: readonly (string | null | undefined)[], groupCount: number): number;
// draw-preview.ts: DrawPreviewParams.unitIds?: readonly (string|null)[]  → DrawPreview.unitCollisionFloor?: number (GROUP only)
```
API: body `groupSeedingMode?: 'POT_ORDER'|'SNAKE'`, `separateByUnit?: boolean`; `EffectiveParams.groupSeedingMode: GroupSeedingMode | null` (GROUP only), `separateByUnit: boolean`; preview `unitOutlook: { total; withUnit; floor; crowded: {code; name; count}[] }` (GROUP); generate response + audit `unitCollisions: number`; warning `UNIT_SEPARATION_RELAXED` when > 0. Draw summary + `drawAuditFields.params` carry both flags. `EntryBrief.unit: {id; code; name} | null`.

## Architecture
```
wizard (mode, separateByUnit) → POST preview/generate → DrawParamsService (entries + unitId) → planDraw → allocateGroups
   mode undefined|POT_ORDER && !separateByUnit → old code (unchanged)
   POT_ORDER && separateByUnit → pots: pot 1 fixed A..G; pot k ≥ 2: spread(pot, one slot per group;
                                  a partial last pot targets the first k of rng.shuffle(groups), as today)
   SNAKE → allocateSnake (group-snake-allocation.ts) → spread() when separateByUnit else tier lottery
persist Draw.groupSeedingMode/separateByUnit + audit {unitCollisions} → summary → group cards warn by unit
```
Pseudocode (`group-snake-allocation.ts`):
```
sizes = groupSizes(n, G); count[g] = 0; seeded = entries.filter(seed != null).sort(byStrength); unseeded = rest (input order)
snake = []; for row = 0.. while snake.length < n: cols = row even ? 0..G-1 : G-1..0; for g of cols: if rowFill[g] < sizes[g]: snake.push(g)
tiers over seed ranks: [1],[2],[3-4],[5-8],[9-16],…  (rank r = index+1 in `seeded`)
for tier: targets = tier.map(r => snake[r-1]); place(tier members, targets)
rest = snake.slice(seeded.length)                       // remaining capacity, as a multiset
place(unseeded, rest)
place(items, targets) = separateByUnit ? spread(items, targets) : zip(rng.shuffle(items), targets)
slot inside a group = insertion order (top seed = slot 1; round-robin uses slot order)
```
`spread(items, targets)` (`unit-spread.ts`, deterministic):
```
order = rng.shuffle(items); stable-sort by unit size in `items` desc (null units last)
for e of order: open = distinct groups left in targets
   cost(g) = e.unit ? members of e.unit already in g : 0
   pick among argmin cost: most remaining target slots in g, then rng.int(ties)
repair: repeat ≤ items² times: find a, b in items, group(a) ≠ group(b), whose swap lowers Σ collisions → swap
collisions(g) = Σ_u max(0, count(g,u) − 1)
```
If the property sweep finds a shape where `spread` misses the floor for unseeded-only input, add the fallback "deal units largest-first cyclically over groups with capacity" before repair (still deterministic).

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| `Draw.groupSeedingMode` | `POT_ORDER` (= today) | `draw-params.service.ts` → `draw-planner.ts` → `allocateGroups` | `SNAKE`: snake + tier lottery |
| `Draw.separateByUnit` | `false` (= today, G1b "không tránh CLB") | same path (02c reuses it for MAIN) | spread units over groups; warn when impossible |
Omitted request fields = defaults. Stored per draw, so a redraw/replay (V5a) knows the rules used.

## Related Code Files
- **Create:** `packages/competition-engine/src/{group-snake-allocation.ts,unit-spread.ts,group-snake-allocation.test.ts,unit-spread.test.ts,group-allocation-replay.test.ts,group-allocation-golden.json}`; `packages/db/prisma/migrations/<ts>_add_draw_group_seeding/migration.sql`; `apps/api/src/modules/draws/{draw-unit-outlook.ts,draw-planner.test.ts}`; `apps/api/test/draw-group-seeding.e2e-spec.ts`; `apps/admin/src/pages/event-hub/{draw-unit-outlook-alert.tsx,draw-group-rules-fields.tsx}`; `apps/admin/test/same-club-groups.test.mjs`; `apps/admin/test/browser/{draw-group-seeding.browser.mjs,draw-group-seeding.fixture.tsx,draw-group-seeding.html}`
- **Modify:** `packages/db/prisma/schema/draws.prisma`; engine `packages/competition-engine/src/{types.ts,group-allocation.ts,draw-preview.ts,draw-preview.test.ts,index.ts}`; API `apps/api/src/modules/draws/{draw-dtos.ts,draw-params.service.ts,draw-planner.ts,draw-generation.service.ts,draw-view.ts}`, `apps/api/src/modules/matches/match-view.ts`; admin `apps/admin/src/pages/event-hub/{draw-params-step.tsx,draw-wizard.tsx,use-draw-preview.ts,draw-types.ts,same-club-groups.ts,draw-panel.tsx}`, `apps/admin/src/api/write-warnings.ts`
- **Delete:** none
- **Must not touch:** `knockout-generator.ts`, `seed-positions.ts`, `bye-allocation.ts`, `group-to-knockout-placement.ts`, `group-qualifier.service.ts` (02c); team/tie files (02e); `draws-and-matches.prisma` (02e); `docs/**`.

## Implementation Steps
1. **Golden first (on HEAD, before any edit):** `group-allocation-replay.test.ts` runs `allocateGroups` for seeds `s0..s39` × shapes (n, G) ∈ {(9,3),(12,4),(13,3),(16,4),(23,6),(40,8),(64,16)} with mixed seeded/unseeded/points entries; write `group-allocation-golden.json` once from HEAD output; test compares deep-equal. Also add the API `draw-planner.test.ts` golden for `planDraw` GROUP with a fixed `randomSeed`.
2. **Schema + migration** (after 02a's migration is committed): `draws.prisma` adds `groupSeedingMode GroupSeedingMode @default(POT_ORDER)` and `separateByUnit Boolean @default(false)` with comments; `migrate dev --create-only --name add_draw_group_seeding`; check SQL only has the enum + two `ADD COLUMN … DEFAULT`; append rollback block.
3. **Engine:** `types.ts` (`unitId`, `GroupSeedingMode`); `unit-spread.ts`; `group-snake-allocation.ts`; `group-allocation.ts` adds the two optional params and dispatches **before** its current loop (old body untouched); `draw-preview.ts` optional `unitIds` → `unitCollisionFloor`; export new modules in `index.ts`. Each file < 200 lines.
4. **API:** DTO fields; `draw-params.service.ts` selects `unitId` in the entries query, resolves `groupSeedingMode = kind === 'GROUP' ? body.groupSeedingMode ?? 'POT_ORDER' : null`, `separateByUnit = kind === 'GROUP' ? body.separateByUnit ?? false : false` (02c widens to MAIN), passes `unitIds` to `previewDraw`; `draw-unit-outlook.ts` builds `unitOutlook` (one `unit.findMany` for names; keeps the service < 200 lines). `draw-planner.ts` passes flags and returns `unitCollisions` (`countUnitCollisions`). `draw-generation.service.ts` persists both columns, audits `unitCollisions`, returns `warnings: ['UNIT_SEPARATION_RELAXED']` when > 0. `draw-view.ts` adds both flags to summary and audit params. `match-view.ts` brief selects `unit {id code name}` and maps `unit`.
5. **Admin** — first `ui-consistency:finding-patterns` (draw wizard params, Alert usage in the wizard, group card warnings). `draw-group-rules-fields.tsx` (GROUP only, rendered by `DrawParamsStep`): Radio "Cách xếp hạt giống vào bảng" with "Theo nhóm hạt giống (hiện tại)" / "Rắn (ITTF): 1→A, 2→B… rồi quay lại"; extra "Hạt giống cùng nhóm (3–4, 5–8…) được bốc ngẫu nhiên vào các bảng của nhóm đó."; Switch "Tách VĐV cùng đơn vị", extra "VĐV/cặp cùng đơn vị (Đoàn) được chia vào các bảng khác nhau khi có thể.". `draw-unit-outlook-alert.tsx` (warning, only when switch on): floor > 0 → "Đơn vị {name} có {count} VĐV, nhiều hơn số bảng: sẽ có bảng có VĐV cùng đơn vị."; `withUnit = 0` → "Chưa VĐV nào có đơn vị, không tách được. Gán đơn vị ở tab Đăng ký.". `use-draw-preview.ts`/`draw-types.ts`: values + body + `DrawPreviewInitial` include both fields; `draw-wizard.tsx` only maps them in `formValuesOf` and passes `preview?.unitOutlook` (≤ 4 lines; stays < 200). `draw-panel.tsx` passes the draft's flags into `initial`. `same-club-groups.ts`: key = `entry.unit` when present (label "cùng đơn vị ({name})"), else today's club key/label. `write-warnings.ts`: `UNIT_SEPARATION_RELAXED` → "Có bảng còn VĐV cùng đơn vị vì đơn vị có nhiều VĐV hơn số bảng.". Last: `ui-consistency:verifying`.

## Todo List
- [x] golden JSON captured on HEAD · [x] migration + rollback rehearsed · [x] spread + snake engine · [x] property sweep green · [x] API params/outlook/audit · [x] admin toggles + warnings (finding-patterns → verifying; UI check closed)

## Success Criteria
- **Must pass on HEAD and after:** `group-allocation-replay.test.ts`, `draw-planner.test.ts` golden (flags off/omitted = identical groups and slots).
- **F** `group-snake-allocation.test.ts`: G=4, 16 seeds: seed 1→A, 2→B, {3,4}→{C,D}, ranks 5–8 → one per group (row 2 reversed D..A), tier order varies across seeds but is fixed per seed; G=6 n=23 group sizes = `splitEvenly`; partial last row skips full groups; seed gaps (1,2,5,9) tiered by rank; unseeded fill respects capacity.
- **F** `unit-spread.test.ts` (property sweep, 300 seeds × G 2..8 × n 3G..5G, random unit sizes incl. nulls): unseeded-only → collisions == `unitCollisionFloor`; every unit spread `max per group ≤ ceil(n_u/G)`; no improving pair swap left (2-opt); seeded tiers stay on their tier targets; same seed → same output.
- **F** `draw-preview.test.ts`: `unitCollisionFloor` (7 of one unit, 6 groups → 1).
- **F** `draw-group-seeding.e2e-spec.ts`: preview echoes `POT_ORDER`/false; generate SNAKE + separate with 12 entries (4 units × 3), G=3 → 0 collisions, columns stored, audit `unitCollisions: 0`, flags in summary; 5 of one unit, G=4 → warning + audit 1; MAIN/QUALIFYING echo `groupSeedingMode: null`; publish/swap unaffected; `EntryBrief.unit` present.
- **F** `same-club-groups.test.mjs`: unit key preferred, club fallback. **F** browser `draw-group-seeding.browser.mjs` (mocked): toggles send `groupSeedingMode`/`separateByUnit`; outlook alerts; redraw prefills flags; group card unit warning.
- Regression: engine suite (incl. `group-placement-*`, `best-placed-*`), `draws.e2e-spec.ts`, `draw-formats.e2e-spec.ts`, `draw-group-member-swap.e2e-spec.ts`, `draw-locks.e2e-spec.ts`, `cache-tags-coverage.e2e-spec.ts`; browser `knockout-formats.browser.mjs`.
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/competition-engine test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run src/modules/draws/draw-planner.test.ts test/draw-group-seeding.e2e-spec.ts test/draws.e2e-spec.ts test/draw-formats.e2e-spec.ts test/draw-group-member-swap.e2e-spec.ts test/draw-locks.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/admin test && node --test --test-concurrency=1 apps/admin/test/browser/draw-group-seeding.browser.mjs apps/admin/test/browser/knockout-formats.browser.mjs
```

## Rollback SQL (comment block in the migration; rehearse `BEGIN … ROLLBACK` + once `COMMIT` and re-deploy on `_test`)
```sql
ALTER TABLE "Draw" DROP COLUMN "separateByUnit"; ALTER TABLE "Draw" DROP COLUMN "groupSeedingMode"; DROP TYPE "GroupSeedingMode";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_draw_group_seeding';
```
Before code rollback: draws generated with `SNAKE`/separate keep their groups (data only); old code simply cannot redraw them the same way. Audit keeps the flags.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Old draws change (rng call order) | L×H | Dispatch before any rng call; golden captured on HEAD |
| Greedy misses the optimum | M×M | Repair pass + property sweep vs floor; documented cyclic-deal fallback |
| Large n slow (repair O(n²) swaps) | L×M | n ≤ 26 groups × 20 = 520; cap repair iterations; perf assertion < 200 ms for n = 520 |
| Users expect seeds moved to avoid units | M×L | Copy says seeds stay in their tier; `UNIT_SEPARATION_RELAXED` explains |

## Security Considerations
- No new routes; same `tournaments.create` permissions. `randomSeed` exposure rules unchanged. Unit names in briefs are admin-only payloads.

## Next Steps
- 02c widens `separateByUnit` to MAIN, adds pins into `group-snake-allocation.ts`. V5a replays SNAKE draws from `randomSeed` + flags.

## Unresolved questions
- Should unseeded entries follow the snake by ranking points (strength order) instead of a random draw? Chosen: random draw (ITTF "remaining players drawn"). Alternative: keep `byStrength` order for unseeded rows (+0.25 d, same files).
- Global default for the two switches (AppSetting `draw.defaultGroupSeedingMode`) — not added (YAGNI); add later in `tournament-settings.ts` if BTC wants ITTF on by default.

## Lead decisions (Session 2 — override defaults above where they differ)
- Unseeded entries in SNAKE mode: random draw (as planned). No global AppSetting defaults for draw switches.
See [decisions](decisions.md).

## Gate result (2026-12-06)
- Work: `v2/02b` HEAD 53e6fd7 (6 commits from main 23d631c). Gated on integration branch `v2/b-int` (90aa025, with 02e and 40c). Not merged, not pushed. Dev report: `reports/fullstack-developer-261206-p02b.md`. Review `reports/code-reviewer-261206-p02b.md` 9/10. UI check closed.
- Migration `20261206100000_add_draw_group_seeding` (add-only; rollback rehearsed on `_test`). Migrations now 36.
- Lead decisions: SNAKE tiers clipped at snake row ends (one seed per group per row); warning `UNIT_SEPARATION_INCOMPLETE` added beside `UNIT_SEPARATION_RELAXED`; unseeded entries drawn at random.
- Known limit: POT_ORDER + separation keeps pot 1 fixed (spec), so unseeded-only POT_ORDER input can exceed the unit collision floor. The floor is required for SNAKE and spread-only. Owner decision 2026-12-06: keep pot 1 fixed as specified (known limit; use SNAKE for the best separation).
- Gate (`reports/tester-261206-v2b-regression-gate.md`): first run not green, 2 test-side defects, no product bug (fixed: harness wiring in 48a24b3 on 02e; pinned clock in 25e0725 on `registration-payment-view.test.ts`). Targeted engine 21/21, API 31/31, `draw-group-seeding.browser.mjs` 5/5. Full admin browser rerun after the fixes 329/329: gate GREEN.
