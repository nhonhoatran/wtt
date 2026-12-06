# Phase 02c — developer report (2026-12-06)

Worktree F:/wtt-wt/v2-02c, branch v2/02c, 8 commits on main 3ea1134 (this report is the 8th). Env p36a (`kamito_tt_w1p36a_test`, 37 migrations after this one).

## Commits
9807361 golden captured on HEAD before edits (`knockout-replay.test.ts` + `knockout-golden.json`: entries 5/8/12/16/24/33/64/100 × seedCount 0/2/4/8/16 × qualifier slots 0/2 × 40 seeds; a group-fed placement snapshot) · 82dc58c migration `20261206110000_add_draw_pins_and_bye_balance` (hand-written, add-only: `Draw.pins Json?` + CHECK `Draw_pins_array_check`, `Draw.balanceByesByHalf` NOT NULL DEFAULT false; rollback block in file; rehearsed deploy → rollback → redeploy on `_test`; migrate diff empty) · 52e45a3 engine (`knockout-seed-pins.ts`, `knockout-unit-separation.ts`, `group-place-unit-exchange.ts`; `generateKnockout` takes `pins`, `separateByUnit`, `balanceByesByHalf`; `allocateSnake`/`allocateGroups` take group pins; `groupPinWarnings`) · 213b855 API (DTO `pins` + `balanceByesByHalf`, `draw-pins.ts`, params/planner/generation/view, `group-place-units.ts` hooked into the first group-place fill, e2e) · 93e79ce ui-consistency-checklist-p02c.md · cd87cea admin · aec4c9a admin browser spec (not run).

## Behaviour
Flags off / omitted → byte-identical (knockout golden and group-fed snapshot green; no new keys in draws, audit or responses unless set).
- **Pins (MAIN, not group-fed):** applied after `seedPositions` as swaps, no rng call. A pin off the seed's tier slots is kept and raises `PIN_OFF_PATTERN`. 422 `INVALID_PIN` with `fields["pins.i"]` (not a seed, out of range, pinned twice, two on one slot, unknown group).
- **Pins (GROUP):** SNAKE only (`PINS_REQUIRE_SNAKE` otherwise). A pinned seed takes one of its tier's targets. If its group is outside the tier, the seed's own target is dropped and `PIN_OUTSIDE_TIER` is raised. Overfilling a group gives `INVALID_PIN` with the spec message.
- **Pins refused:** QUALIFYING and group-fed MAIN → `PINS_NOT_SUPPORTED`.
- **Unit separation (MAIN):** cost is 4^(R − meeting round) per same-unit pair. Seed tiers are spread in their own slots, unseeded entries are placed greedily and then repaired by swaps (sweep of 200 draws; size 128 under 300 ms). `UNIT_SEPARATION_RELAXED` when first-round same-unit pairs remain. Audit carries `unitCost` and `unitFirstRoundPairs`.
- **Group-fed MAIN with separation:** at the first fill, swaps same-place refs within a half, from different groups. A swap is kept only if no layout counter gets worse and the unit cost drops. Audit carries `unitExchanges`.
- **QUALIFYING:** ignores unit separation (lead decision); it is echoed as false.
- **Bye balance:** `maxPerHalf = ceil(byes/2)`. Byes still go to the top seeds; the next seed in the short half takes the overflow bye (lead decision).
- **Admin:**
  - MAIN gets 2/4/8/16 shortcuts, disabled above max(1, size/2) or the entry count.
  - Switches "Tách VĐV cùng đơn vị" and "Chia đều BYE cho hai nửa nhánh"; the BYE switch is hidden when the MAIN draw is fed by groups.
  - Seeds step gets a "Ghim" column: position input for MAIN, group select for GROUP+SNAKE, seeds only.
  - Refused pins are listed as "Ghim thứ N: …".
  - Warning labels for both pin codes.
  - A MAIN draft redraw keeps its switches and pins.

## Tests
- Engine: 48 files, 473 tests (new: seed pins, unit separation incl. sweep/perf, bye balance, group-place exchange, snake pins, replay).
- API, phase list + group seeding + placement specs: 14 files, 98 tests (`draw-pins-and-knockout-units.e2e-spec.ts` 6, `draw-pins.test.ts` unit); timing spec skipped without `API_TIMING=1`.
- Admin unit: 284.
- Workspace typecheck, lint and build all pass.

Pending (lead): `draw-pins-and-presets.browser.mjs` (7 tests) + fixture/html, regression `knockout-formats` + `draw-group-seeding` browser specs, client Playwright, full-flow.

## Deviations
- The preview response carries top-level `warnings` (pin warnings).
- The `draw.generate` audit carries `warnings` when non-empty; this also applies to 02b GROUP draws that raise one.
- A MAIN redraw initial carries `seedCount` along with pins, so an untouched redraw keeps them valid. Switches are carried only when on.
- `group-qualifier.service.ts` +5 lines to call the exchange at the first fill.
- `draw-main-from-groups-params.ts` reads `separateByUnit` from the body.
- `draw-types.ts` is now 203 lines (types only).
- `ui-consistency:values` was not invoked separately; the values came from the checklist's counts.

## Open
- The `UNIT_SEPARATION_RELAXED` label talks about groups ("bảng") but is also raised for MAIN first-round pairs, as the spec lists. A bracket-specific wording may be wanted.
- POT_ORDER + separation still keeps pot 1 fixed (owner decision, unchanged).
