# Phase 02c — Seed pinning, seed-count presets, knockout unit separation and balanced byes (Group V2-C)

**Status: merged into main 6c35f6b (2026-12-07, owner approved; gated on v2/02c 97c48c8; post-merge gate green)** · **Priority P1** · **Effort ~3 d** · **Schema migration: YES** (additive: `Draw.pins JSONB NULL` + CHECK array, `Draw.balanceByesByHalf BOOLEAN NOT NULL DEFAULT false`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-02c-seed-pinning-seed-count-presets-and-knockout-unit-separation.md`
Blocked by: 02a, 02b (same draw files; runs alone in V2-C). Reuses `Draw.separateByUnit` from 02b.

## Context Links
- ITTF 3.6 (V2 brief): HS1 pos 1, HS2 last, HS3–4 drawn into S/2, S/2+1, HS5–8 quarter edges, HS9–16 eighth edges; byes = S−M to top seeds first, balanced across halves; group winner and runner-up of one group in opposite halves, **priority over unit separation**; step 6 unseeded drawn at random with unit separation.
- Engine: `packages/competition-engine/src/{knockout-generator.ts:31-79,seed-positions.ts,bye-allocation.ts:16-46 (maxPerHalf),bracket-regions.ts (seedTierPositions, groupLayoutIssues, halfOf, quarterOf),group-to-knockout-placement.ts,fill-placeholder-positions.ts:27,best-placed-assignment.ts (exchange precedent)}`; 02b files `group-snake-allocation.ts`, `unit-spread.ts`.
- API: `apps/api/src/modules/draws/{draw-dtos.ts,draw-params.service.ts,draw-main-from-groups-params.ts,draw-planner.ts,draw-generation.service.ts,draw-view.ts,group-qualifier.service.ts:66-133,best-placed-fill.ts}`.
- Admin: `apps/admin/src/pages/event-hub/{draw-params-step.tsx,draw-seeds-step.tsx,draw-wizard.tsx,use-draw-preview.ts,draw-types.ts,draw-panel.tsx}`.
- Gap analysis A4/A5. Today seeds can only be swapped **after** generation (`POST /draws/:id/swap`).

## Overview
1) Pin chosen seeds to a bracket position (MAIN) or a group (GROUP, SNAKE only) **before** the draw; the rest is drawn by the rules. 2) Quick seed-count presets 2/4/8/16 (free integer stays). 3) `separateByUnit` for MAIN: unit-aware tier lottery + unit-aware step 6; group-fed MAIN separates units at `place-group-qualifiers` by swapping same-place placeholders without breaking any group rule. 4) `balanceByesByHalf`: byes per half differ by ≤ 1.

## Key Insights
- Pins are request data snapshotted on `Draw.pins` (null = none): no new table, no lifecycle; redraw prefills them from the draft. V5a replays with them.
- Pins are applied **after** `seedPositions` (same rng calls) as swaps → no pins = identical draw. A pin to a non-pattern slot frees that seed's pattern slot for the draw (warning, not error).
- Meeting-round cost for KO: two slots p, q first meet in round `mr = 32 − Math.clz32((p−1) ^ (q−1))` (1 = first round); same-unit pair cost `4^(R − mr)` (R = rounds), so earlier meetings dominate.
- Bye imbalance today: tier 5–8 seeds land in random quarter edges, so 6 byes can split 4/2. `allocateByePositions` already supports `maxPerHalf`; the flag passes `Math.ceil(byeCount / 2)` → the bye skips to the next seed of the short half. Group-fed MAIN already caps halves (unchanged).
- Group-fed MAIN cannot separate units at generation (placeholders). At first fill, swapping two `GROUP_PLACE` refs of the **same place in the same half** keeps "runner-up opposite own winner"; candidate swaps are rejected if `groupLayoutIssues` gets worse; place 1 (winners = seeds) never moves.

## Requirements
```prisma
// draws.prisma, Draw:
// Seeds pinned before the draw: [{ entryId, position } | { entryId, group }]; null = none. Snapshot for replay.
pins Json?
// MAIN (not group-fed): byes per half differ by at most one (ITTF); false = today's seed-order allocation.
balanceByesByHalf Boolean @default(false)
```
SQL extra: `ALTER TABLE "Draw" ADD CONSTRAINT "Draw_pins_array_check" CHECK ("pins" IS NULL OR jsonb_typeof("pins") = 'array');`
Engine (exact): `DrawParamsErrorCode` + `'INVALID_PIN'`; `DrawParamsErrorDetails.pinEntryIds?: string[]`.
```ts
export type SeedPin = { entryId: string; position: number } | { entryId: string; group: string };
// knockout-generator.ts KnockoutParams + { pins?: readonly Extract<SeedPin, {position: number}>[]; separateByUnit?: boolean; balanceByesByHalf?: boolean }
// KnockoutDraw + { warnings?: ('PIN_OFF_PATTERN')[] ; unitCost?: number }
// allocateGroups params + { pins?: readonly Extract<SeedPin, {group: string}>[] } (SNAKE only) → warnings PIN_OUTSIDE_TIER via a sibling result helper
export function meetRound(p: number, q: number): number;                       // knockout-unit-separation.ts
export function exchangeGroupPlacesForUnits(input: { positions; size; groupCodes; entryByPlace: ReadonlyMap<string, string>;
  unitOf: (entryId: string) => string | null; bestGroups?: ReadonlyMap<number, string> }): { positions: BracketPositionData[]; exchanges: { from: number; to: number }[] };
```
API body: `pins?: ({entryId: uuid; position: int ≥ 1} | {entryId: uuid; group: /^[A-Z]$/})[]` (≤ 64), `balanceByesByHalf?: boolean`; `separateByUnit` now also for MAIN. Errors (422): `PINS_NOT_SUPPORTED` "Nhánh này không ghim hạt giống được." (QUALIFYING, group-fed MAIN); `PINS_REQUIRE_SNAKE` "Ghim vào bảng chỉ dùng với cách xếp Rắn (ITTF)."; `INVALID_PIN` with `fields["pins.<i>"]`: "VĐV không có trong danh sách bốc thăm" · "Chỉ ghim được hạt giống" · "VĐV được ghim hai lần" · "Vị trí ngoài nhánh (1–{size})" · "Hai hạt giống cùng một vị trí" · "Không có bảng {code}" · "Bảng {code} vượt số VĐV vì ghim quá nhiều hạt giống". `CANNOT_PLACE` with BYE balance + pins: "Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE.". Warnings (generate response + audit): `PIN_OFF_PATTERN`, `PIN_OUTSIDE_TIER` (also two pins of one tier in one group), `UNIT_SEPARATION_FIRST_ROUND` (MAIN: a same-unit first-round pair remains; label "Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính"); GROUP keeps `UNIT_SEPARATION_RELAXED` / `UNIT_SEPARATION_INCOMPLETE` (02b).

## Architecture
```
wizard: presets → seedCount; seeds step pin cells → pins; switches → separateByUnit, balanceByesByHalf
 → preview/generate → draw-pins.ts (validate vs entries, seedCount, preview size/groups) → planDraw
 MAIN: seedPositions(rng) → applySeedPins (no rng) → [separateSeedTiers(rng)] → place seeds
       → allocateByePositions({maxPerHalf: ceil(b/2)} if balance) → qualifiers (unchanged) → step 6:
          separate ? spreadInBracket(unseeded, free slots, meet-round cost, rng) : zip(rng.shuffle(unseeded), free)
 GROUP SNAKE: pinned seeds go to their group; tier targets drop one occurrence of that group (else drop the
       seed's own target + PIN_OUTSIDE_TIER); rest = remaining capacity walked in snake order (== 02b when no pins)
 group-fed MAIN: generation unchanged; place-group-qualifiers (first fill only, flag on the MAIN draw):
       fillBestPlaced → exchangeGroupPlacesForUnits → fillGroupPlaces → audit unitExchanges
persist Draw.pins / balanceByesByHalf / separateByUnit; summary + audit params echo them
```
`spreadInBracket` / `separateSeedTiers` (greedy + repair as `unit-spread.ts`): items = unseeded (or one tier's unpinned seeds), slots = free positions (or that tier's current slots); cost(e, s) = Σ same-unit placed q `4^(R − meetRound(s, q))`; process items largest unit first, rng tie-break; repair swaps between items while total cost drops. Seeds 1–2 and pinned seeds never move. `exchangeGroupPlacesForUnits`: return unchanged if any `GROUP_PLACE` slot already holds an entry; else loop (≤ slots² tries): for pairs (s, t) with same `place ≥ 2`, same `halfOf`, different group → swap `sourceRef`; keep if `groupLayoutIssues` (all four counters) not worse than the base and unit cost lower.

## Switch
| Key | Default | Where read | Effect |
|---|---|---|---|
| `Draw.separateByUnit` (MAIN) | `false` | `draw-params.service.ts` → planner / `group-qualifier.service.ts` | unit-aware tiers + step 6; group-fed: swaps at first fill |
| `Draw.balanceByesByHalf` | `false` | planner → `generateKnockout` | byes split ≤ 1 between halves |
| `Draw.pins` | `null` | planner | pinned seeds placed first; others drawn |
Seed-count presets are UI shortcuts only (no stored switch). QUALIFYING ignores all three (echoed false/null).

## Related Code Files
- **Create:** engine `packages/competition-engine/src/{knockout-seed-pins.ts,knockout-unit-separation.ts,group-place-unit-exchange.ts}` + tests `{knockout-seed-pins,knockout-unit-separation,knockout-bye-balance,knockout-replay,group-place-unit-exchange}.test.ts`, `knockout-golden.json`; `packages/db/prisma/migrations/<ts>_add_draw_pins_and_bye_balance/migration.sql`; API `apps/api/src/modules/draws/{draw-pins.ts,draw-pins.test.ts,group-place-units.ts}`, `apps/api/test/draw-pins-and-knockout-units.e2e-spec.ts`; admin `apps/admin/src/pages/event-hub/{draw-seed-count-presets.tsx,draw-seed-pin-cell.tsx,use-draw-pins.ts,draw-knockout-rules-fields.tsx}`, `apps/admin/test/browser/{draw-pins-and-presets.browser.mjs,draw-pins-and-presets.fixture.tsx,draw-pins-and-presets.html}`
- **Modify:** `packages/db/prisma/schema/draws.prisma`; engine `packages/competition-engine/src/{types.ts,knockout-generator.ts,group-allocation.ts,group-snake-allocation.ts,group-snake-allocation.test.ts,index.ts}`; API `apps/api/src/modules/draws/{draw-dtos.ts,draw-params.service.ts,draw-main-from-groups-params.ts,draw-planner.ts,draw-generation.service.ts,draw-view.ts,group-qualifier.service.ts}`, `apps/api/src/common/filters/http-exception.filter.ts` (only if `fields` is not already passed through for 422); admin `apps/admin/src/pages/event-hub/{draw-params-step.tsx,draw-seeds-step.tsx,draw-wizard.tsx,use-draw-preview.ts,draw-types.ts,draw-panel.tsx}`, `apps/admin/src/api/write-warnings.ts`
- **Delete:** none
- **Must not touch:** `seed-positions.ts`, `bye-allocation.ts`, `group-to-knockout-placement.ts`, `group-places-layout.ts`, `best-placed-*.ts` (call them, never edit); group standings/tiebreak (02d); team files (02e); `docs/**`.

## Implementation Steps
1. **Goldens on HEAD first:** `knockout-replay.test.ts` + `knockout-golden.json` for `generateKnockout` (seeds `s0..s39` × sizes 5/8/12/16/24/33/64/100 × seedCount 0/2/4/8/16 × qualifierSlots 0/2) and a `place-group-qualifiers` audit snapshot in the e2e (flags off → no `unitExchanges` key).
2. **Schema + migration** after 02e's migration is committed (`--create-only --name add_draw_pins_and_bye_balance`; only two `ADD COLUMN` + CHECK); append rollback block.
3. **Engine:** `knockout-seed-pins.ts` `applySeedPins(slots, seeds, pins)` (swap: the seed on the pinned slot takes the pinned seed's pattern slot; otherwise the pattern slot is freed; `PIN_OFF_PATTERN` when the position ∉ `seedTierPositions(size, seed)`). `knockout-unit-separation.ts` (`meetRound`, `separateSeedTiers` for tiers ≥ 3–4, `spreadInBracket`). `knockout-generator.ts` wires pins → tiers → byes cap → step 6 exactly in the Architecture order; old branch keeps `rng.shuffle(unseeded)`. `group-snake-allocation.ts` handles group pins + capacity error `INVALID_PIN` (details `pinEntryIds`). `group-place-unit-exchange.ts`. Export from `index.ts`.
4. **API:** DTO fields; `draw-pins.ts` validates (codes/messages above) using the resolved entries, `seedCount`, preview `size`/`groupCount` and `groupSeedingMode`; `draw-params.service.ts` echoes `pins`, `separateByUnit` (GROUP + MAIN), `balanceByesByHalf` (plain MAIN) and returns warnings; `draw-main-from-groups-params.ts` carries `separateByUnit` for group-fed MAIN; planner passes flags; generation persists the three columns, audit `effective` + `warnings`; `draw-view.ts` adds `pins`, `balanceByesByHalf` to summary/audit params. `group-place-units.ts` loads `Entry.unitId` for `entryByPlace` + best-placed entries and calls `exchangeGroupPlacesForUnits`; `group-qualifier.service.ts` calls it between `fillBestPlaced` and `fillGroupPlaces` only when the MAIN draw has `separateByUnit` (≤ 8 added lines), audits `unitExchanges`.
5. **Admin** — first `ui-consistency:finding-patterns` (wizard fields, table cell editors like `entry-seed-cell.tsx`, small button groups). `draw-seed-count-presets.tsx`: buttons "2" "4" "8" "16" (size small) under "Số hạt giống" for MAIN, `aria-label` "Đặt {n} hạt giống", disabled when `n > max(1, size/2)` or `n > entryCount`. `draw-knockout-rules-fields.tsx` (MAIN): Switch "Tách VĐV cùng đơn vị" extra "Hạt giống và luật nhất–nhì cùng bảng được ưu tiên trước, rồi mới tách đơn vị."; Switch "Chia đều BYE cho hai nửa nhánh" (plain MAIN only) extra "BYE vẫn dành cho hạt giống cao nhất; hai nửa nhánh chênh nhau tối đa 1 BYE.". Group-fed MAIN text in `draw-wizard.tsx` becomes "Nhánh chính lấy người đi tiếp từ vòng bảng. Chọn có tách đơn vị hay không rồi bốc thăm.". `draw-seeds-step.tsx` column "Ghim" (MAIN: position input placeholder "Tự động"; GROUP + SNAKE: group select "Tự động"; hidden otherwise) for seeded rows only, hint "Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống."; state in `use-draw-pins.ts`, prefilled from the draft's `pins` via `draw-panel.tsx` `initial`. Warnings labels: `PIN_OFF_PATTERN` "Có hạt giống được ghim ngoài vị trí theo luật.", `PIN_OUTSIDE_TIER` "Có hạt giống được ghim vào bảng ngoài nhóm hạt giống của mình.". Keep `draw-wizard.tsx` < 200 lines (extract `use-draw-wizard-body.ts` if needed). Last: `ui-consistency:verifying`.

## Todo List
- [x] goldens on HEAD · [x] migration + rollback rehearsed · [x] pins engine (MAIN + GROUP) · [x] KO unit separation + exchange · [x] bye balance · [x] API validation/persist/audit · [x] admin presets, pins, switches (finding-patterns → verifying; UI check 14/14)

## Success Criteria
- [x] **Must pass on HEAD and after:** `knockout-replay.test.ts`; 02b group goldens; flags off → `place-group-qualifiers` output identical.
- [x] **F** `knockout-seed-pins.test.ts`: no pins = `seedPositions`; pin 3→S/2+1 swaps with 4; pin 2→1 swaps 1 and 2; pin to a non-seed slot frees the pattern slot + `PIN_OFF_PATTERN`; byes follow actual seed slots.
- [x] **F** `knockout-unit-separation.test.ts` (sweep sizes 8–128, 200 seeds, random units): `meetRound` table; no same-unit first-round pair when ≤ 1 per first-round match is possible; no improving swap left among unseeded; tier seeds stay in tier slots; pins fixed; deterministic.
- [x] **F** `knockout-bye-balance.test.ts` (sizes 8–64 × seeds 0..S/2 × all bye counts): `|top − bottom| ≤ 1`; every bye faces the best seed still allowed in its half.
- [x] **F** `group-place-unit-exchange.test.ts`: swaps only same place/same half; `groupLayoutIssues` never worse; place 1 fixed; unit cost drops; no-op once filled.
- [x] **F** `group-snake-allocation.test.ts` additions: group pin in tier; outside tier warning; overflow `INVALID_PIN`.
- [x] **F** `draw-pins.test.ts` + `draw-pins-and-knockout-units.e2e-spec.ts`: every error code/message; pins stored/echoed/prefilled; GROUP pins need SNAKE; QUALIFYING 422; flags persisted; group-fed fill with flag audits `unitExchanges` and keeps layout issues; publish/swap still work.
- [x] **F** browser `draw-pins-and-presets.browser.mjs` (mocked; 12/12 after fix round 3): presets set the field and disable over max; pin cells send `pins`; switches send flags; warnings shown.
- [x] Regression: engine suite (`group-placement-*`, `best-placed-*`, `seed-positions`, `bye-allocation`), `draws.e2e-spec.ts`, `draw-formats.e2e-spec.ts`, `best-placed-qualifiers-withdrawal.e2e-spec.ts`, `draws-large-knockout.e2e-spec.ts`, `draw-post-publish.e2e-spec.ts`, `cache-tags-coverage.e2e-spec.ts`; browser `knockout-formats`, `draw-group-seeding`.
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/competition-engine test && pnpm typecheck && pnpm lint
pnpm --filter @kamito/api exec vitest run src/modules/draws test/draw-pins-and-knockout-units.e2e-spec.ts test/draws.e2e-spec.ts test/draw-formats.e2e-spec.ts test/best-placed-qualifiers-withdrawal.e2e-spec.ts test/draws-large-knockout.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts
pnpm --filter @kamito/admin test && node --test --test-concurrency=1 apps/admin/test/browser/draw-pins-and-presets.browser.mjs apps/admin/test/browser/knockout-formats.browser.mjs apps/admin/test/browser/draw-group-seeding.browser.mjs
```

## Rollback SQL (comment block; rehearse `BEGIN … ROLLBACK` + once `COMMIT` and re-deploy on `_test`)
```sql
ALTER TABLE "Draw" DROP CONSTRAINT "Draw_pins_array_check"; ALTER TABLE "Draw" DROP COLUMN "pins"; ALTER TABLE "Draw" DROP COLUMN "balanceByesByHalf";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_draw_pins_and_bye_balance';
```
Pins stay recoverable from `draw.generate` audit rows after rollback.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Pin swaps produce an invalid bracket (BYE vs BYE) | L×H | byes allocated after pins from actual seed slots; existing BYE invariant tests in sweep |
| Unit exchange changes public placeholder labels of a published MAIN | M×M | only on first fill (no entries yet), audited `unitExchanges`; same path as best-placed exchanges |
| Cost search slow at 128 slots | L×M | greedy + bounded repair; perf assertion < 300 ms at size 128 |
| `group-qualifier.service.ts` lock/order regressions (W8 37b) | L×H | no new locks; run `draw-placement-*` e2e from W8 |

## Security Considerations
- Same permissions (`tournaments.create` preview/generate, `tournaments.update` placement). Pins are not secret; `randomSeed` rules unchanged. Validation prevents pinning entries outside the sub-event.

## Next Steps
- V5a draw visualiser replays from `randomSeed` + flags + `pins` ("bỏ qua ô đã ghim"). Docs (after wave): `draws-and-groups.md` (seeding, pins, units, byes).

## Unresolved questions
- Bye balance: chosen "cap per half, bye passes to the next seed of the short half". Alternative ITTF reading: constrain the 5–8 lottery so the bye-holding seeds split halves (changes `seed-positions.ts`, +0.5 d).
- QUALIFYING unit separation across sections not covered (flag ignored). Add if BTC uses qualifying with units (+1 d).
- Pins for non-seeded entries refused. Alternative: allow any entry (validation only, +0.25 d).

## Lead decisions (Session 2 — override defaults above where they differ)
- Bye balance: planner's reading (cap per half, next seed in the short half gets the bye). QUALIFYING ignores unit separation in v1.
See [decisions](decisions.md).

## Gate result (2026-12-07)
- Work: `v2/02c` HEAD 97c48c8 (worktree `F:/wtt-wt/v2-02c`), on main `3ea1134`. Not merged, not pushed, not committed by the gate. Gate `reports/tester-261207-v2c-regression-gate.md`: **GREEN**. Dev report: `reports/fullstack-developer-261206-p02c.md`. UI check: `reports/ui-check-261206-p02c.md` 14/14 items match (read from code, not rendered).
- Review `reports/code-reviewer-261206-p02c.md`: 9/10 (re-review 6226bc4) → 8.5/10 (follow-up, F-M1 and F-M2 medium) → 9/10 (fix round 3, 9b1882a and 48d7ac5).
- Fix round 3 (97c48c8): F-M1 notice cleared on pin edit (`onPin` → `setDropped(null)`). F-M2 refusal retry keeps the pending user edit (pending body ref in `useDrawPreview`, `retryWithoutRefusedPins`). F-L6 ledger test (sum of accepted deltas = cost change, `group-place-unit-exchange.test.ts`).
- Migration 37 `20261206110000_add_draw_pins_and_bye_balance` (add-only). Rollback rehearsed on `_test` (82dc58c). `migrate status` up to date on the 3 DBs.
- Gate numbers: full gate at 1a319e8, delta gate after 97c48c8. Lint, typecheck, build green. Engine 476 pass (targeted 6 files 57/57). Shared 365, ui-tokens 15, ranking 43, client unit 433, worker 142. Admin unit 295/295. API 1622 pass / 2 fail / 2 skip (the 2 fails are the known login-limit pair on the gate DB; 14/14 on clean DB); targeted API 13 files 96/96. Admin browser 341/341 (`draw-pins-and-presets` 12/12). Full-flow desktop and mobile green. Client Playwright prod 264 / 0 / 30 skip.
- Accepted lows (no fix before merge):
  - L7: exchange reruns if a reopen clears every `GROUP_PLACE` slot.
  - L8: `FIRST_ROUND_REMATCH` count is taken before the exchange, so it can overstate (negligible).
  - L9: seeds-step pin drop removes one pin per render (harmless).
  - F-L1: a drop on the draw step is silent (notice shown on params step only).
  - F-L2: a second drop in the same edit replaces the first drop's names.
  - F-L3: the GROUP chain does not report the seed-count reset (unlikely).
  - F-L4: the notice can name pins inactive under POT_ORDER.
  - F-L5: `unitSwapDelta` is public through `export *`.
  - R3-L1: the retry can strip a pin that is valid in the newest body (rare; the notice names it; KISS alternative noted in F-M2).
  - R3-L2: the F-L6 sum check is close to a tautology; only the per-swap `< 0` check catches ledger bugs.
  - R3-L3: no test for index mapping when the pin order differs.
- Carried (documented as known limits in the changelog): QUALIFYING ignores unit separation and bye balance (v1); pins accept seeded entries only; bye-balance reading per lead decision.
- Owner open: approve merge of `v2/02c` into `main`; login-limit pair (owner item #1 in plan.md).
