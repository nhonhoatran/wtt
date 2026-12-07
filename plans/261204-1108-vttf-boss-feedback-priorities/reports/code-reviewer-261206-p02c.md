# Code review: phase 02c (seed pins, seed-count presets, knockout unit separation, balanced byes)

## Re-review (6226bc4) — score 9/10

Read-only again. Bash is still blocked, so nothing was run and every point below comes from reading the code at the current worktree head.

### Fixes verified
- **H1, stale draft pins on a redraw** (`draw-preview-fallback.ts`, `use-draw-preview.ts:79-85`, `use-draw-wizard-body.ts:45-47`).
  - If the first preview refuses the draft's pins or seed count with `INVALID_PIN`, `INVALID_SEED` or `PINS_REQUIRE_SNAKE`, the wizard reseeds without `pins` and without `seedCount`.
  - The `GROUP_TOO_LARGE` fallback now drops the pins together with `groupCount`.
  - `pinsDropped` empties the `useDrawPins` state too, so the stale pins are not sent again. While the fallback is pending, the error is hidden and the wizard shows loading.
  - **The retry cannot loop.** Each fallback removes keys from the seed. `seedWithoutStalePins` returns null once the seed has neither `pins` nor `seedCount`, and `seedWithoutOversizedGroupCount` returns null once it has no `groupCount`. The worst chain is GROUP_TOO_LARGE, then INVALID_SEED, then stop: two retries at most.
  - The notice reads "Đã bỏ các ghim không còn hợp lệ". The lead chose one shared wording; it is not the longer text I suggested, which is fine.
- **Safety net** (`use-draw-wizard-body.ts:51-59`, `draw-pin-rules.ts:44-49`).
  - It runs only away from the seeds step. `handled.current === body` means each body is handled once.
  - The pins named in `fields` are looked up against `body.pins`, which is exactly the list that was sent. If no pin is named, all pins are dropped.
  - **It cannot loop.** The next body sent has strictly fewer pins, and `refusedPinIds` returns null when the body has none. So there are at most as many retries as there were pins.
  - `schedule` changes identity on every render, so the effect re-runs on every render. The `handled` guard and the null check make those runs no-ops.
  - `editFailure` is `live.error` of the current key: TanStack v5 `placeholderData` keeps data, not errors, and `gcTime: 0`. So the indices cannot be read against the wrong body.
- **Pins dropped on a params change** (`keepFittingPins`): pins above the new seed count or beyond the new group count are dropped before the preview. A pin whose entry is unknown is kept and left to the API, with the safety net behind it. `resolveGroupCount` cannot throw, so it is safe inside the form change handler.
- **M2** (`group-snake-allocation.ts:99-101`): the warning is now raised when `targets.indexOf(group) < 0`, which covers both a group outside the tier and a group of the tier already taken by another pin of that tier. A test covers the second case (`group-snake-allocation.test.ts:120`). The path without pins is untouched.
- **M3: the delta cost equals the full cost change** (`group-place-unit-exchange.ts:46-50`).
  - Unit `ua` sits on slot a, unit `ub` on slot b, and `ua ≠ ub`. The swap only changes pairs that include a or b. Pairs within one unit are scored by `BracketUnits.cost(unit, slot, skip=other slot)`, and the a–b pair is never same-unit.
  - So Δ = cost(ub@a, skipping b) + cost(ua@b, skipping a) − cost(ua@a) − cost(ub@b), which is exactly the change in `knockoutUnitCost` (a sum over pairs).
  - After a swap is accepted, the ledger and `unitAt` are updated for both slots.
  - The choice of swap is the same as before, because cost = base + Δ: the first strictly lowest Δ wins, and the layout check still runs only for candidates that improve the cost.
  - There is a perf test (26 × 4, 3 units, under 300 ms). The old full-cost-drops test still passes through the full `knockoutUnitCost`.
- **L1:** `preview()` is byte-identical to main again.
- **L3:** `balancedWithPins` maps `CANNOT_PLACE` to the Vietnamese text only when BYE balance is on and there are pins. The planner test asserts the message.
- **UNIT_SEPARATION_FIRST_ROUND:** the API code, label, admin unit test and e2e agree. The spec warning list is updated.
- **Flags off is still identical.** The rng lines of `generateKnockout` (58, 67, 78, 82, 99, 103) are unchanged since the first review. `balancedWithPins(false, …)` just calls through. The planner adds no keys when the flags are off, and the SNAKE path without pins is unchanged.
- **No new locks** in `group-qualifier.service.ts`. Its only locks are still `loadDrawLocked` and `lockGroups`, and line 103 is unchanged. The only database read in `group-place-units.ts` is still the one `entry.findMany`.

### Remaining (all Low)
- **R1.** `balancedWithPins` also rewrites the generator's other `CANNOT_PLACE` ("No room for qualifier slots away from BYEs") whenever balance and pins are both on. In that state the pins and the balance cap are the cause anyway, so the message still points at the right fix. Accept.
- **R2.** `limitsOf` falls back to the stale `preview.seedCount` when the seed-count field is cleared, but the API then uses the default ratio. A pin that no longer fits gets through the pre-check and is caught by the safety net. Accept.
- **R3.** The safety net also drops a pin that the user mistyped on the seeds step if they press "Quay lại" while the preview is refused. The notice shows, and this follows from the lead's design. Accept.
- **R4.** Nothing in the repo asserts Δ against the full cost directly. The developer's "same results on 275 shapes" check is not committed. Optional: in the sweep test, add `expect(costAfter − costBefore).toBe(Σ accepted Δ)`.
- L7, L8 and L9 are still open, as accepted.

### Could not verify
- No test, typecheck, lint or browser run on my side. The developer reports engine 475, admin 293, browser 11/11, and 7 in the API e2e.
- Whether `knockout-golden.json` changed after 9807361 (no git). The code paths with the flags off are unchanged, as shown above.

**Status:** DONE
**Summary:** H1, M1 (through the pre-check and the safety net), M2, M3, L1 and L3 are fixed correctly. Neither retry can loop. The M3 delta equals the full cost change. Flags off is unchanged, and there are no new locks.

Branch v2/02c (F:/wtt-wt/v2-02c), commits 9807361..7ac40b8 on main 3ea1134. Read-only review. Bash was blocked by the hook environment, so nothing was run and the review was done by reading code. Old code was read from the main checkout f:/wtt, which is at 3ea1134.

**Score: 7.5/10**

**Note:** the worktree changed while I was reviewing. `draw-generation.service.ts:79` now raises `UNIT_SEPARATION_FIRST_ROUND`, where it raised `UNIT_SEPARATION_RELAXED` on my first read. `write-warnings.ts` and the e2e changed to match. I reviewed what is on disk now; see item 8.

## Verified
- **Flags off gives the same draw.**
  - `generateKnockout` (`knockout-generator.ts:57-105`) makes the same rng calls as the main version: `seedPositions`, then `allocateByePositions` (`...{}`, so `maxPerHalf` still defaults to Infinity), then the qualifier shuffle, then `rng.shuffle(unseeded)`.
  - `seedAt` is built from the same `seedSlots`, and pins and separation are skipped when they are empty or false.
  - The planner adds the keys only when they are set (`draw-planner.ts:70-72`).
  - SNAKE with no pins: `planSnake`'s `rest` (first `used[g]` occurrences removed) equals the old `snake.slice(seeded.length)` in the same order, and the tier items and targets are the old ones. So the 02b goldens still hold.
  - Because the old and new code paths are the same, the golden would match whether it was captured before or after the engine edits. I could not check the commit order itself (no git).
- **Must-not-touch files:** `bye-allocation.ts` is byte-identical to main (compared side by side). `seed-positions.ts`, `bracket-regions.ts`, `group-to-knockout-placement.ts`, `group-places-layout.ts`, `best-placed-*.ts` and `fill-placeholder-positions.ts` contain no 02c symbols (grep only).
- **Pins (MAIN):**
  - `applySeedPins` uses no rng.
  - A seed already on the pinned slot takes the pinned seed's pattern slot. Pinned seeds can never be displaced later, because `seenPositions` blocks a second pin on the same slot.
  - `PIN_OFF_PATTERN` uses `seedTierPositions`.
  - BYEs use `seedOrder` built from the actual slots after pins and separation. `allocateByePositions` only puts a BYE on a free partner slot, so BYE vs BYE cannot happen. Pins that make an infeasible bracket give `CANNOT_PLACE` (see L3).
- **API validation** (`draw-pins.ts`):
  - The codes and the 7 field messages match the spec text.
  - QUALIFYING and group-fed MAIN give `PINS_NOT_SUPPORTED`, checked first. GROUP without SNAKE gives `PINS_REQUIRE_SNAKE`.
  - Entries are the CONFIRMED entries of the sub-event and stage, so a pin cannot reach another sub-event.
  - The 422 `fields` pass through the exception filter. Zod union errors come back as `pins.<i>`.
- **meetRound:** `32 − clz32((p−1)^(q−1))` is correct. Any slot with no first-round clash costs strictly less than one with a clash, because Σ_{r≥2} 2^(r−1)·4^(R−r) < 4^(R−1). So the greedy always avoids a first-round pair when an open slot allows it.
- **Repair swap gain** (`knockout-unit-separation.ts:88`) is correct, since swapped items have different units so their costs do not interact.
- **Fixed seeds and determinism:** seeds 1–2 and pinned seeds are "settled" and never move. Each tier is spread over its own current slots. Only the injected rng is used, and sorts are stable. The perf test (128 slots, 32 seeds, 8 units) asserts under 300 ms.
- **Bye balance:** cap = `ceil(b/2)` means the halves differ by at most 1 when allocation succeeds. The 5–8 tier's quarter edges are always 2 top and 2 bottom, so imbalance only comes from a partly filled tier, which the cap fixes.
- **Group-place unit exchange:**
  - It swaps only place ≥ 2, same place, same half, different group.
  - Every `groupLayoutIssues` counter must be ≤ the base value, and the cost must drop.
  - Place 1 and BEST_PLACED slots never move.
  - It is a no-op once any GROUP_PLACE slot holds an entry.
  - `group-qualifier.service.ts`: 3 lines change, and the only new database call is `entry.findMany`, with no new lock, so the W8 37b lock order is kept. The audit gets `unitExchanges` only when the switch is on (the e2e checks there is no key when off).
- **Migration:** adds two columns only (`BOOLEAN NOT NULL DEFAULT false` needs no table rewrite), plus the CHECK constraint, with a rollback block. It is ordered after 02e's `20261206100100`.
- **Security:** pins appear only in the admin summary and audit. The public bracket serializer is a whitelist and has no `pins`. The controller is untouched, so permissions are unchanged.

## High

### H1. A MAIN or GROUP redraw whose draft pins are no longer valid leaves the wizard stuck (same pattern as P27c / P01d)
- **Where:**
  - `draw-panel.tsx:32,36,57` puts the draft's `pins` and `seedCount` into `initial`.
  - `use-draw-preview.ts:54` sends them in the first ("defaults") preview.
  - `draw-wizard.tsx:133` renders the params form only when `defaults` loaded.
  - `draw-preview-fallback.ts` only recovers from `GROUP_TOO_LARGE`.
- **How it happens:** after the draft is made, any of these makes the first preview return 422:
  - A pinned entry withdraws or changes stage: "VĐV không có trong danh sách bốc thăm".
  - Its seed is cleared or moved above the draft's seed count, for example through "Gợi ý theo BXH" apply or the Đăng ký tab: "Chỉ ghim được hạt giống".
  - Entries drop so the bracket halves: the pin position is now out of range, or the carried `seedCount` exceeds size/2 (`INVALID_SEED`). The second case is new, because a MAIN redraw never carried `seedCount` before.
  - GROUP: the `GROUP_TOO_LARGE` fallback drops `groupCount` but keeps the group pins, so with fewer default groups "Không có bảng H" fails a second time.
- **Result:**
  - Only the error Alert shows. "Tiếp tục" is disabled because `!preview`, and the seeds step, the only place to clear a pin, cannot be reached.
  - Closing and reopening the wizard sends the same `initial` again.
  - The seeds step's pin-drop effect (`draw-seeds-step.tsx:52-54`) only sees CONFIRMED rows on the current page, so a withdrawn pinned entry can never be dropped even from inside the wizard.
- **Fix:** about 15 lines in the admin.
  - Extend the fallback: when the defaults call fails with `INVALID_PIN`, `PINS_NOT_SUPPORTED`, `PINS_REQUIRE_SNAKE` or `INVALID_SEED`, and the seed has `pins` or `seedCount`, reseed without `pins` and `seedCount`.
  - Reset the `useDrawPins` state at the same time. It is initialised from `initial.pins` separately, and `onParamsChange` would send the stale pins again.
  - Show "Ghim của bản nháp không còn hợp lệ nên đã bỏ; hãy ghim lại ở bước Hạt giống."
  - Apply the same strip in `seedWithoutOversizedGroupCount` (drop pins together with `groupCount`).
  - Add a browser case: a mocked first preview returns 422 INVALID_PIN, then the form appears with the notice.

## Medium

### M1. Lowering the seed count, or changing the qualifier count, while pins are set leaves the params step stuck
- **Where:** `use-draw-wizard-body.ts:27-30` always sends the pins state. If seed 6 is pinned and seedCount goes from 8 to 4, the preview returns 422 "Ghim thứ 1: Chỉ ghim được hạt giống."
- **Result:** "Tiếp tục" is disabled (`blocked` includes `previewError`), so the user cannot reach the seeds step to clear the pin. The only way out is to put the old value back. A qualifier-count change that halves the bracket does the same with an out-of-range position.
- **Fix:** either
  - store the seed number with each pin in `useDrawPins` and drop pins whose seed is above the new `seedCount` in `onParamsChange`, or
  - when the error code is `INVALID_PIN`, add a "Bỏ các ghim" button to the error Alert that calls `setPin` for each pin and reschedules.

  The second option also covers H1 while inside the wizard.

### M2. GROUP: two pins of one tier into the same group raise no warning
- **Where:** `group-snake-allocation.ts:98`. The warning checks `!own.includes(group)`.
- **Example:** G=4, tier 3–4 targets [C, D]. Pin seed 3 to C and seed 4 to C. The second pin finds no C left and drops its own target D. C is in `own`, so there is no `PIN_OUTSIDE_TIER`.
- **Result:** group C gets two tier 3–4 seeds and D gets none. This breaks "one seed per group per row" without any warning.
- **Fix:** warn when the pin cannot take a target of its own group:
  ```ts
  const hit = targets.indexOf(group);
  if (hit < 0) warnings.add('PIN_OUTSIDE_TIER');
  const at = hit >= 0 ? hit : [targets.indexOf(own[i] as number)].find((x) => x >= 0) ?? targets.length - 1;
  ```
  Add a test with G=4 and seeds 3 and 4 both pinned to C.

### M3. Group-place exchange performance is not tested at the largest shape and runs inside the placement transaction
- **Where:** `group-place-unit-exchange.ts:51-69`.
- **Cost:** each round tries every same-place same-half pair. Each try copies the layout and runs a full `knockoutUnitCost` and `groupLayoutIssues` (`placeOf` is a linear find per group and place, plus `seedTierPositions` per group).
- **Estimate:** at 26 groups × 4 places (about 470 pairs per round, about 20k operations each, several improving rounds) this is several hundred million simple operations, roughly seconds. That time is spent while the draw and group locks are held (30 s timeout). The tests stop at 8 groups.
- **Fix:**
  - Add a perf test (26 × 4, 3 units, under 300 ms).
  - If it is slow, compute the cost delta for the two moved slots only, since only two units change, and call `groupLayoutIssues` only for pairs that already improve the cost (it is already checked second; keep that order).

## Low
- **L1. Preview `warnings` (deviation).** Additive, and only present when non-empty, which is fine. The admin never reads it: `postPreview` returns `.data`. Either show `PIN_OFF_PATTERN` / `PIN_OUTSIDE_TIER` as an Alert in the wizard before commit (useful), or drop the key (YAGNI). Either choice is acceptable.
- **L2. `draw.generate` audit `warnings` for GROUP (deviation).** Accept. It is additive, appears only when non-empty, and fills a 02b gap (the audit did not record the warning).
- **L3. Balance plus pins can return an English 422.** With `balanceByesByHalf` and pins that pack seed-vs-seed matches into one half, `allocateByePositions` throws `CANNOT_PLACE` "Cannot place N BYEs…", while the same pins without balance are feasible. Example: size 16, 10 entries, 6 seeds pinned in the top half. `engineToHttp` passes the English text through. Map it on the MAIN path to "Không chia đều BYE được với các ghim này; bỏ bớt ghim hoặc tắt chia đều BYE."
- **L4. "No new keys unless set" in the developer report is not accurate.** `EffectiveParams` always carries `pins` and `balanceByesByHalf`, so every preview and generate `params`, every audit `effective` and every summary now has `pins: null, balanceByesByHalf: false`. This is what the spec asks for and is additive, but the report wording is wrong.
- **L5. Redraw prefill (deviation).** Accept: it carries `seedCount` only with pins and switches only when they are on. This is correct for an untouched redraw because the form takes the echoed `params`. It is the source of the new INVALID_SEED path in H1.
- **L6. `draw-types.ts` at 203 lines (deviation).** Accept. It is types only; optionally move `SeedPin` and the pin types into `draw-pin-types.ts`.
- **L7. Exchange runs again if every group slot is cleared.** If a reopen clears all GROUP_PLACE entries (for example a single reopen per group across every group), the next placement runs the exchange again on a published bracket. This is an edge case; accept it or add an audit check that refuses when an earlier `unitExchanges` audit exists.
- **L8. `FIRST_ROUND_REMATCH` and `firstRoundClashes` are computed before the exchange.** The exchange keeps the count at or below the base, so the warning can only overstate. Negligible.
- **L9. Seeds-step pin-drop effect drops one pin per render.** Two rows dropped in the same render re-add each other's pin through the stale `pins` closure, so it takes several renders (and several debounced previews) to settle. Harmless; it can be fixed by a functional `setPins` update.

## Item 8 (lead question): wording of the MAIN warning
- **On disk now:** the API raises a separate code `UNIT_SEPARATION_FIRST_ROUND` for MAIN (`draw-generation.service.ts:79`) with the label "Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính" (`write-warnings.ts:19`). There is an admin unit test and the e2e asserts it.
- **Recommendation:** keep this rather than choosing the label by draw stage in the admin.
  - The code has never been released (02c is unmerged), so adding it breaks nothing.
  - It keeps the 02b meaning of RELAXED ("forced by unit size") and INCOMPLETE intact for GROUP.
  - The label states no cause, which is right because on MAIN the cause can be unit size, fixed seeds 1–2 or a pin.
- **Leftovers to close:**
  - Update the spec's warning list (`phase-02c…md:43`) and the developer report line 13.
  - The e2e title says "cannot be avoided": correct for its fixture (every MS entry in one unit), but that test was added after the developer's "6 tests" run (the file now has 7), so it has not been run.
  - The pin labels lost the trailing "." that the spec text has. Cosmetic; keep the house style without the period.
- **If the lead prefers no new API code,** the smallest alternative is an optional `overrides` argument: `showWarnings(message, warnings, overrides?: Record<string, string>)`. Then in `draw-wizard.tsx:94` pass `kind === 'MAIN' ? { UNIT_SEPARATION_RELAXED: 'Có VĐV cùng đơn vị gặp nhau ngay ở vòng đầu nhánh chính' } : undefined`. This is 4 lines and no API change. I still prefer the separate code.

## Could not verify
- Nothing was run: no engine, API or admin tests, typecheck or lint (Bash blocked by the hook environment).
- Golden commit order: whether `knockout-golden.json` was written before 52e45a3 and never regenerated (no git). This is mitigated by the code-path equivalence shown above.
- Byte equality of the must-not-touch files other than `bye-allocation.ts` (grep only).
- Exchange runtime at 26 × 4 (M3 is an estimate).
- Browser spec `draw-pins-and-presets.browser.mjs` (the developer did not run it either).
- The concurrent edit (FIRST_ROUND code): whether it is committed and whether the 7th e2e case passes.

**Status:** DONE_WITH_CONCERNS
**Summary:** The engine work is sound. Flags-off draws make the same rng calls as before, pins and BYEs cannot produce BYE vs BYE, the meet-round cost strictly favours avoiding first-round pairs, the exchange keeps the group layout rules, and there are no new locks. The main defect is H1: a redraw carrying draft pins (and now seedCount) that are no longer valid leaves the wizard stuck, the same pattern as P27c and P01d.
**Concerns:** H1 should be fixed before merge. M1–M3 are small follow-ups. The worktree was being edited during the review (item 8).

## Follow-up review (6226bc4..1a319e8) — score 8.5/10

Read-only. Bash was still blocked, so nothing was run; everything below comes from reading the worktree head. Commits: 4b7dd17 (engine `unitSwapDelta` and its test), fe46e27 (dropped-pins notice), a7a5bc7 (browser assertions).

### Verified
- **M3 delta equals the full cost** (`group-place-unit-exchange.ts:31-34`).
  - `unitA === unitB` returns 0, which also covers both null.
  - When one side is null, `cost(null, …)` is 0, so only the moving unit is counted, and each term skips the other slot.
  - The exchange loop now uses only `unitSwapDelta`. After an accepted swap it updates the ledger and `unitAt` for both slots.
  - The new test (`.test.ts:93-122`) compares the delta with the full `knockoutUnitCost` before and after. It runs sizes 4 to 128, about 20% empty slots and 1 to 4 units, for roughly 1,100 deterministic checks. This closes R4 for the delta function itself.
- **Notice on every drop.** All three drop paths call `setDropped`, so `pinsNotice` is the only notice and there is no duplicate Alert. The paths are:
  - draft fallback: `pinsDropped` and the effect at `use-draw-wizard-body.ts:46-50`
  - pre-check: `onParamsChange:68-71`
  - safety net: `:54-62`
- **Text and names.**
  - `pinsDroppedText` gives the lead's wording, and adds the generic sentence when any name is unknown.
  - `seedCountReset` is true only when the stale-pins fallback removed a carried `seedCount`.
  - Names resolve: draft pins through `draftPinEntries` (the draft positions still list a withdrawn entry), and pins set in the wizard through `note()` on the seeds-step rows.
  - `entryIds` is never empty on any path.
- **No infinite retry.** This is unchanged from the re-review: each body the safety net sends has strictly fewer pins, `handled` guards the same body, and the draft fallback strips keys.
- **Hook dependencies** are fine. `replacePins` is a stable setState. `schedule` changes on every render, which costs nothing because of the `handled` guard.
- **Tests assert the behaviour.**
  - The unit test covers all four text forms.
  - The browser specs check that no notice shows before the drop (`:192`), and that the notice shows after a seed-count drop, a group-count drop, a draft seed-count drop, a stale draft with the reset sentence, and a qualifier safety-net drop.
  - The qualifier spec also proves the refused body was sent once with the pin.

### Medium
- **F-M1. The notice goes stale; `dropped` is never cleared.**
  - Example: seed count 4→2 drops Dũng's pin and the notice appears. The user sets the count back to 4, re-pins Dũng on the seeds step and returns. The params step still says "Đã bỏ ghim của Dũng…" although Dũng is pinned.
  - Fix (1 line): call `setDropped(null)` in `onPin`. The user has now seen the pins and edited them by hand.
  - Optional: also clear it at the start of `onParamsChange` when nothing drops, so the notice always describes the last change.
  - Add a browser step: re-pin, go back, and expect the notice count to be 0.
- **F-M2. The safety net's reschedule cancels a pending user edit.** This was already there at 6226bc4 and I missed it in the re-review.
  - At `use-draw-wizard-body.ts:61` the safety net calls `schedule(withPins(body, …))` from the refused body B1. If the user changed a field after B1 was sent (B2 is still debouncing), `schedule` calls `clearTimeout` on B2.
  - The body then goes back to B1's params, while the form shows the newer values. The summary and the commit follow B1, not what is on screen.
  - The window is the debounce plus the request time after a refused body, so it is realistic during the qualifier or "Quay lại" flows.
  - Fix: keep the last scheduled body in a ref in `useDrawPreview` (`pending.current = next` in `schedule`, cleared when the timer fires). The safety net then filters the refused pins out of `pending.current ?? body`.
  - Alternative: when `debouncing`, only drop the pins from the state and let B2 (which still carries the pin) be refused and handled on its own turn.

### Low
- **F-L1. A drop on the "Bốc thăm" step is silent.**
  - `pinsNotice` is rendered only inside the `current === 'params'` block (`draw-wizard.tsx:151`), but the safety net and the draft fallback also run on the draw step.
  - This happens when `refetch()` after `DRAW_VERSION_CONFLICT` re-runs the preview and an entry changed in the meantime. The pins are dropped and rescheduled, and the user presses Bốc thăm again without seeing whose pin went.
  - It is rare: Refine's QueryClient does not refetch on window focus, and the dashboard opts in explicitly.
  - Fix: render the notice outside the params block, for example next to the error Alert.
- **F-L2. A second drop replaces the first one's names.**
  - Example: the pre-check drops X, then within about a second the safety net drops Y from the same change. The notice then names only Y.
  - Consider `setDropped((prev) => merge)` until the next user edit. This is rare, because the pre-check and the API usually catch different pins.
- **F-L3. In the GROUP chain, the seed-count reset is not reported.**
  - The chain is GROUP_TOO_LARGE (pins dropped, `seedCountReset: false`) followed by INVALID_SEED (`seedCount` dropped). At the second step the seed has no `pins`, so `setPinsDropped` does not run again and " Số hạt giống trở về mặc định." is missing.
  - This is unlikely, because GROUP_TOO_LARGE means entries were added.
  - Fix: also set it when `seed.seedCount != null && fallback.seedCount == null`, merging with any earlier drop.
- **F-L4. The notice can name inactive pins.** A group-count change while the mode is POT_ORDER (pins kept in state but not sent) drops them and shows the notice. This is harmless, because they would not fit once the user switches back to SNAKE.
- **F-L5. `unitSwapDelta` is now public.** `index.ts:12` re-exports it through `export *`, so it becomes part of the engine package API. This is acceptable. Optionally mark it `@internal` or import it in the test only.
- **F-L6. The ledger updates are still not asserted.** Nothing checks the ledger and `unitAt` updates over a sequence of accepted swaps. The sweep test checks only that the final cost is below the starting cost.
  - Optional: return or accumulate the accepted deltas and assert `Σ delta === cost(after) − cost(before)` in the sweep test.

**Status:** DONE_WITH_CONCERNS
**Summary:** M3's delta is proven equal to the full cost change, and the notice now appears on every drop path in the params step, with names and the seed-count suffix. Two medium issues remain: the notice is never cleared (stale after re-pinning), and the safety net's reschedule can cancel a pending user edit, which was already present at 6226bc4.

## Re-review fix round 3 (9b1882a, 48d7ac5) — score 9/10

Read-only (Bash blocked; nothing run). The "Follow-up review (6226bc4..1a319e8)" section that F-M1/F-M2/F-L6 come from lives only in the `v2-02c` worktree copy of this report, not here.

### Verified
- **F-M1 fixed.** `onPin` calls `setDropped(null)` (`use-draw-wizard-body.ts:81`). `onPin` only runs on the seeds step, where the safety net is off, so no refusal can set the notice again in the same turn. The `pinsDropped` effect only fires when `pinsDropped` changes, so the draft notice does not come back. Browser `:206-214` (set 4, re-pin Dũng, go back, expect count 0) fails on the old code: nothing else clears `dropped`, because `onParamsChange` with no pins never calls `setDropped`.
- **F-M2 fixed.**
  - `schedule` sets `pending.current = next` before it clears the timer, and the timer callback sets it to null before `setBody` (`use-draw-preview.ts:89-98`).
  - The safety net strips the refused pins from `pendingBody() ?? body`. `refusedPinIds` still reads the indices against `refused.pins` (the body that was actually sent) and strips by entryId, so different pin order in the newest body is handled correctly.
  - Pending ref lifecycle:
    - It is cleared when the timer fires.
    - On unmount the timer is cleared and the stale ref is unreachable.
    - There is no other cancel path. Every `schedule` overwrites the ref.
  - No stale closure: `pendingBody` reads the ref when it is called, and `schedule` only touches refs and setters. Both are recreated on every render, so the effect re-runs on every render, but the `handled` guard makes that harmless, as before.
  - Ordering: if the timer fires before the refusal reaches React, `body` has already changed. `live.error` then belongs to the new key and is null, so the old refusal is ignored and the newest body is checked on its own. This is correct either way.
- **Each refusal is handled once.** `handled.current = body` is set before `schedule`. The body only changes when the timer fires, so a pending body at refusal time is always a user edit, never the net's own retry.
- **No loop.**
  - With `newest = null`, the retry has strictly fewer pins: `refusedPinIds` returns a non-empty subset of the pins sent.
  - With a newest body, the newest pins that were not refused may be refused next (for example, another pin that is invalid under the new params). The API names them by index into the retry body that was sent, they are stripped on the next turn, and the count goes down again.
  - Bodies with more pins only come from user edits. The unit test loop (`:75-82`) proves termination at 3 rounds and that the `pins` key is removed.
- **The new browser case (`:330-364`) tells fixed code from broken code.**
  - `holdRefusals` is armed before `fill('0')`. The poll (`:346`) proves the refused body is in flight before the click. "Đặt 2 hạt giống" is enabled (placeholder size 16, so max 8) and keeps An's pin (seed 1 ≤ 2), so the pending body carries it.
  - After `release()`, the 422 reaches React in tens of milliseconds, well inside the 400 ms debounce. The fixed code retries `{q0, s2}`. The old code rescheduled `{q0, s4}`, so the poll at `:351` and the commit `seedCount === 2` both fail on it.
  - Timing caveat: if CI is slow enough that the refusal lands after the debounce, the s2 body is sent itself, refused, and retried as `{q0, s2}`. The test then passes on both old and new code. It does not flake, it just stops discriminating. That is acceptable.
- **Unit test (`draw-pin-rules.test.mjs:62-84`)** covers: the newest body preferred over null, all pins refused (the key is dropped), a newest body without pins kept as it is, strictly fewer pins per round, and a failure that is not a pin refusal.
- **F-L6 test (`group-place-unit-exchange.test.ts:53-73`)** is correct. It replays `result.exchanges` on a fresh `BracketUnits` built the same way as production (placeholder entry via `entryByPlace`), asserts each delta is `< 0`, and asserts `Σ delta === cost(after) − cost(before)`. It should pass: `cost` is an integer, and `toBe` on 0 works when nothing was exchanged.

### Medium
None.

### Low
- **R3-L1. The retry can strip a pin that is valid in the newest body.**
  - Example: the user sets qualifiers 4→0 and stops; the {q0, pin 12} preview is in flight. The user types 4 again within the window. The pending {q4, pin 12} is valid, but the retry strips An's pin anyway and shows "Đã bỏ ghim của An vì không còn hợp lệ với thông số mới", which is wrong for the params on screen.
  - It is rare (a reverse edit inside the debounce plus request time) and recoverable (the notice names the pin).
  - KISS alternative, already the "Alternative" in F-M2: when `pendingBody()` is non-null, only set `handled.current = body` and return. The newest body is sent and checked on its own turn, and a second refusal is handled then. This needs no strip and no `newest` parameter.
  - Accept as is or take the alternative. It is not blocking.
- **R3-L2. The F-L6 sum check is close to a tautology.**
  - The test copies production's ledger update and recomputes every delta itself. By telescoping, `Σ true deltas === true cost change` holds for any exchange list once `unitSwapDelta` is correct, and the other `describe` block already proves that.
  - Only the per-swap `toBeLessThan(0)` can catch a production ledger or `unitAt` update bug: a stale ledger makes production accept a swap whose true delta is ≥ 0. That probably shows up across the 120 scenarios, but this is not proven.
  - The stronger option from F-L6: production adds `delta` to each `exchanges[]` item (an additive field), and the test asserts that it equals the replayed delta.
  - Optional.
- **R3-L3. Unit test gap: index mapping when the pin order differs.** The test passes the same `pins` array to `refused` and `newest`. A mutant that resolves `pins.<i>` against `newest.pins` would still pass. Add a case: refused `[e1, e3]`, newest `[e3, e1]`, `pins.0` refused, expect `[e3]` to remain.
- **Still open from the follow-up (not in this round's scope, noted for the lead):**
  - F-L1: a drop on the draw step is silent.
  - F-L2: a second drop replaces the first one's names. This can now also happen when `onParamsChange` drops X and the net drops Y from the same pending edit.
  - F-L3: the GROUP chain does not report the seed-count reset.
  - F-L4: the notice can name inactive pins.
  - F-L5: `unitSwapDelta` is now public.
  - New nit: `setDropped(null)` in `onPin` also clears the " Số hạt giống trở về mặc định." part of a stale-draft notice when the user edits an unrelated pin. This is acceptable: the user is editing pins by hand.

### Could not verify
- Nothing was run: admin unit tests, the browser spec, the engine vitest, typecheck and lint. Bash was blocked.
- Whether the per-swap `< 0` assertion actually catches a ledger mutant in production. This was not mutation-tested.

**Status:** DONE
**Summary:** F-M1 and F-M2 are fixed correctly. The pending ref lifecycle, the guard that handles each refusal once and termination all hold, and the new browser case and unit test tell fixed code from broken code (the browser case only when the refusal lands inside the debounce, as intended). Three low items remain, none blocking.
