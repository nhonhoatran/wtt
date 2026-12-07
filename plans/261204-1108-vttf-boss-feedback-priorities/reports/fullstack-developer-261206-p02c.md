# Phase 02c — developer report (2026-12-06)

Worktree F:/wtt-wt/v2-02c, branch v2/02c on main 3ea1134. Env p36a (`kamito_tt_w1p36a_test`, 37 migrations after this one).

## Commits
**First pass**
- 9807361 golden captured on HEAD before edits (`knockout-replay.test.ts` + `knockout-golden.json`: entries 5/8/12/16/24/33/64/100 × seedCount 0/2/4/8/16 × qualifier slots 0/2 × 40 seeds; a group-fed placement snapshot).
- 82dc58c migration `20261206110000_add_draw_pins_and_bye_balance` (hand-written, add-only: `Draw.pins Json?` + CHECK `Draw_pins_array_check`, `Draw.balanceByesByHalf` NOT NULL DEFAULT false; rollback block in file; rehearsed deploy → rollback → redeploy on `_test`; migrate diff empty).
- 52e45a3 engine (`knockout-seed-pins.ts`, `knockout-unit-separation.ts`, `group-place-unit-exchange.ts`; `generateKnockout` takes `pins`, `separateByUnit`, `balanceByesByHalf`; `allocateSnake`/`allocateGroups` take group pins; `groupPinWarnings`).
- 213b855 API (DTO `pins` + `balanceByesByHalf`, `draw-pins.ts`, params/planner/generation/view, `group-place-units.ts` hooked into the first group-place fill, e2e).
- 93e79ce ui-consistency-checklist-p02c.md.
- cd87cea admin.
- aec4c9a admin browser spec.
- 7ac40b8 this report.

**After the lead's browser run**
- 35e12e2 the fixture lacked the app shell's step-up provider (the seed cell crashed the seeds step).
- In the same commit, the redraw case read the first preview before it was sent.

**After the UI check**
- 43a4a34 API `UNIT_SEPARATION_FIRST_ROUND` for MAIN.
- 736e0d0 its label; pin labels without the full stop.
- c1dcb85 unit switch help per draw type.
- 174678b pins kept valid and reachable: drop on params change, stale draft fallback, player-named errors, Tab chain, position range hint.
- 8759c74 browser cases.

**After the code review**
- 45821cb M2 (PIN_OUTSIDE_TIER for two pins of one tier in one group).
- 7592438 M3 (exchange scored by the two moved slots; 800 → <300 ms at 26 × 4; same results on 275 shapes).
- e234de5 L1 (preview `warnings` dropped).
- 2ec63ba L3 (Vietnamese CANNOT_PLACE for BYE balance + pins).
- Last commit: phase spec warning list + this report.

## Behaviour
Flags off / omitted → same draws: the knockout golden and group-fed snapshot are green, and no rng call is added. `EffectiveParams` always carries `pins` and `balanceByesByHalf`, so preview/generate `params`, the audit `effective` and the draw summary now always show `pins: null, balanceByesByHalf: false` when unset (per spec). Response `warnings`, audit `warnings`/`unitCost`/`unitExchanges` appear only when set.
- **Pins (MAIN, not group-fed):** applied after `seedPositions` as swaps, no rng call. A pin off the seed's tier slots is kept and raises `PIN_OFF_PATTERN`. 422 `INVALID_PIN` with `fields["pins.i"]`.
- **Pins (GROUP):** SNAKE only (`PINS_REQUIRE_SNAKE` otherwise). A pinned seed takes one of its tier's remaining targets. If none is left for its group (outside the tier, or a group another pin of the tier took), the seed's own target is dropped and `PIN_OUTSIDE_TIER` is raised. Overfilling a group gives `INVALID_PIN`.
- **Pins refused:** QUALIFYING and group-fed MAIN → `PINS_NOT_SUPPORTED`.
- **Unit separation (MAIN):** cost is 4^(R − meeting round) per same-unit pair. Seed tiers are spread in their own slots, unseeded entries are placed greedily and then repaired by swaps. `UNIT_SEPARATION_FIRST_ROUND` when a first-round same-unit pair remains. GROUP keeps `UNIT_SEPARATION_RELAXED` / `INCOMPLETE`. Audit carries `unitCost` and `unitFirstRoundPairs`.
- **Group-fed MAIN with separation:** same-place, same-half swaps at the first fill. A swap is kept only if no layout counter gets worse and the cost drops. Audit carries `unitExchanges`.
- **QUALIFYING:** ignores unit separation (lead decision).
- **Bye balance:** `maxPerHalf = ceil(byes/2)` (lead decision). Pins that make it impossible → 422 `CANNOT_PLACE` "Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE.".
- **Admin:**
  - 2/4/8/16 shortcuts and two switches. Help text: "Hạt giống được ưu tiên trước, rồi mới tách đơn vị." on plain MAIN; the phase text on group-fed MAIN.
  - "Ghim" column; Tab goes seed cell → the row's pin cell → next row.
  - MAIN hint gives "Vị trí từ 1 đến {size}".
  - A params change drops pins that no longer fit (seed above the seed count, group beyond the group count) before the preview.
  - Redraw: a first preview refusing the draft pins/seed count (`INVALID_PIN`, `INVALID_SEED`, `PINS_REQUIRE_SNAKE`) retries once without both, and resets the pins. The `GROUP_TOO_LARGE` fallback drops pins too.
  - Every drop the user did not make (params change, refusal, redraw) shows one notice: "Đã bỏ ghim của {tên, …} vì không còn hợp lệ với thông số mới." (else "Đã bỏ các ghim không còn hợp lệ."), plus " Số hạt giống trở về mặc định." when a redraw gave up the draft's seed count.
  - Refused pins read "Ghim của {tên}: …".

## Tests
- Engine: 48 files, 475 tests.
- API spec list + `draw-group-seeding`: 13 files, 96 tests. Includes `draw-pins-and-knockout-units.e2e-spec.ts` 7, with the new FIRST_ROUND case.
- Admin unit: 292.
- Browser `draw-pins-and-presets.browser.mjs`: 10/10.
- Workspace typecheck, lint and build pass.

## Deviations
- The `draw.generate` audit carries `warnings` when non-empty, also for 02b GROUP draws (accepted, L2).
- A MAIN redraw initial carries `seedCount` along with pins. Switches are carried only when on.
- `group-qualifier.service.ts` +5 lines.
- `draw-main-from-groups-params.ts` reads `separateByUnit` from the body.
- `draw-types.ts` is 203 lines (types only, kept).
- `BracketUnits` in `knockout-unit-separation.ts` is now exported (used by the exchange).
- The plain MAIN help text ends with a full stop, like the other help lines of the form.

## Open / known
- L7: the exchange runs again if a reopen clears every group slot.
- L8: `FIRST_ROUND_REMATCH` is counted before the exchange and can only overstate.
- L9: the seeds-step pin-drop effect settles over a few renders.
- Pin dropping on a params change knows seeds from the draft and the seeds-step rows. What it cannot foresee (an unseen entry, a qualifier count that shrinks the bracket) is caught by the safety net (3a24019): away from the seeds step, a preview INVALID_PIN drops the pins named in `fields` (all if none), previews once more and shows the dropped-pins notice. Final: browser spec 11/11, admin unit 294, engine 476 (swap delta checked against the full unit cost, 4b7dd17).
- POT_ORDER + separation still keeps pot 1 fixed (owner decision).

## Fix round 3 (F-M1, F-M2)
- F-M1 (9b1882a): a pin edit on the seeds step clears the dropped-pins notice, so re-pinning a dropped seed and going back no longer shows a stale "Đã bỏ ghim của …".
- F-M2 (9b1882a): `useDrawPreview` keeps the body waiting for the debounce (`pendingBody`). The safety net builds its retry with `retryWithoutRefusedPins` (in `draw-pin-rules.ts`): the newest pending body, else the refused one, without the refused pins. An edit made while the refused body was in flight now reaches the summary and the commit. Each refused body is still handled once, and the retry never carries a refused pin.
- F-L6 (48d7ac5): the sweep test replays the accepted swaps on a fresh ledger; each lowers the cost and their deltas add up to the full cost change.
- F-L1..F-L5 unchanged (accepted).
- Checks: admin lint and typecheck pass; admin unit 295/295 (+1); engine `group-place-unit-exchange.test.ts` 5/5.
- Browser spec (not run here; ports busy): new steps in "a lower seed count drops the pins…" (re-pin, back, no notice) and a new case "an edit made while a refused preview is in flight survives the retry…" (12 cases in the file).
