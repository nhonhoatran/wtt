# Code review: phase 02b (group draw: snake, tier lottery, unit separation)

## Re-check of the fixes (1325187..HEAD: 4a891ef, b5a20fb, 89c4f03) — score 9/10

- **Default-off path:** byte-identical. `allocateGroups` still runs the original loop unless `mode === 'SNAKE' || separateByUnit`. The golden JSON and planner hashes are unchanged since 251418f, and a new explicit `POT_ORDER`/`false` replay case passes. SNAKE without separation never goes through the attempts.
- **Replay:** reproducible. The attempts reuse the same rng and the early stop depends only on deterministic results. A 60-entry SNAKE + separation draw run twice with the same seed gives identical JSON.
- **H2 probes (built dist):**
  - Partial last pot: 0 of 300 draws above the minimum (was 107).
  - Full pots: 0 of 500 (was 17).
  - MS shape, POT_ORDER + separation: 20,000 of 20,000 draws reach 0 (was 12% at 2).
  - Brute-force set: nothing left to check, since no case is above the minimum.
  - SNAKE with 2G seeds: 12 of 500 still above the minimum. None of them improves in 300 alternative rng runs, so these are forced by the tier constraints, and they now get `UNIT_SEPARATION_INCOMPLETE`.
- **Performance:** attempts = clamp(floor(2000/n), 2, 16). In a case built so the minimum cannot be reached, which forces every attempt, times were: n=125 3 ms, n=300 13 ms, n=520 SNAKE 30 ms / pots 9 ms. That is well under 200 ms.
- **M2:** `tiersOf(seedCount, groupCount)` (`group-snake-allocation.ts:35-40`) cuts each tier at the row end. I traced G=3 (tiers [3] [4] [5,6] [7,8] [9] [10–12]) and G=6 (5–6 and 7–8). Probe: seeds 5 and 6 share a group in 0 of 200 draws (was 61). The new tests cover one seed per group per row for G 2–8.
- **Warnings:** `unitWarnings` chooses RELAXED when collisions equal the minimum and INCOMPLETE when they exceed it. Both codes are labelled in `write-warnings.ts`, the wizard calls `showWarnings` after the success toast, and there are browser cases for both toasts (not run). The minimum is in the response and the audit.
- **Runs:** engine 428 pass; typecheck 14/14; lint 9/9; admin unit tests 283 pass; API planner + `draw-group-seeding` (now 6 cases, including POT_ORDER + separation ×5 redraws) + `draws` + `draw-group-member-swap`: 4 files / 33 tests pass on p36a.

### Remaining (all Low)
- **R1.** INCOMPLETE is not covered by an API e2e or a unit test of `unitWarnings`; only the mocked browser toast covers it. Suggested fixture: G=3 SNAKE, seeds 3 and 4 in one unit, which gives floor 0 and 1 collision (deterministic). Or add a 3-line unit test for `unitWarnings`.
- **R2.** `draw-params-step.tsx:43-44` has two stacked JSDoc blocks on `unitOutlook`; merge them.
- **R3.** The INCOMPLETE label "Có bảng còn VĐV cùng đơn vị." gives no reason. Consider adding "(vị trí hạt giống cố định)".
- **L1** kept (MAIN stores POT_ORDER). L4 and L5 are unchanged, as accepted.

**Status:** DONE
**Summary:** All High and Medium findings are fixed and verified by probes; flags-off draws stay byte-identical and replays are reproducible. Only Low items remain.

---
# Original review

Branch v2/02b (F:/wtt-wt/v2-02b), 6 commits on main 23d631c. Read-only review.

**Score: 7/10**

## Verified
- The default-off path is unchanged. `allocateGroups` checks the new options after `groupSizes`, the sort and `groupCodes`, which make no rng calls, and before the original loop, which is unchanged. The API passes `'POT_ORDER'` and `false`, so it takes the old path.
- The golden was captured before the engine edits. Commit 251418f contains only the test, the golden JSON and the planner hashes, and the JSON has not changed since. It covers 7 shapes × 40 seeds, including partial last pots (13/3, 23/6), seed gaps, tied points and unseeded entries. The planner golden hashes groups, rounds and matches. MAIN and QUALIFYING are not covered, but `planDraw`'s MAIN branch is unchanged.
- The engine uses only the injected rng. There are no `Math.random` calls, sorts are stable, and the `Map` and group order is fixed, so the output depends only on the seed. A tier lottery without units is a uniform `rng.shuffle`. With separation on and no units, the spread lottery is also uniform by symmetry.
- Seeds stay on their tier targets: `repair` only swaps items within one `place()` call.
- Repair ends in at most collisions+1 improving rounds, each O(items²). Timings with 520 entries in 26 groups: SNAKE 19–27 ms, pots 4 ms.
- Migration adds only: an enum plus two `NOT NULL DEFAULT` columns, which is safe on existing rows, and it has a rollback block. The test DB is up to date.
- Validation: the zod enum gives 422 on a bad value. GROUP draws get the flags; other kinds get null/false. Both flags are stored, appear in the summary and in the audit `params`, and the audit has `unitCollisions`.
- `EntryBrief.unit` only goes to admin controllers (`admin-draws`, `admin-groups`, `admin-matches`). Exports and match sheets select their own columns. No public leak.
- Redraw prefill flows from `draw-panel` into `initial` and then into the first preview seed. `seedWithoutOversizedGroupCount` keeps the flags.
- All changed files are under 200 lines (largest: `draw-types.ts` 195).
- Runs: engine 43 files / 423 tests pass; typecheck 14/14; lint 9/9; admin unit tests 282 pass; API `draw-planner.test` + `draw-group-seeding` + `draws` + `draw-group-member-swap` e2e 4 files / 32 tests pass on p36a. Browser tests not run, as instructed.

## High

### H1. The `UNIT_SEPARATION_RELAXED` warning never reaches the user, and the developer report says it does
- `apps/admin/src/api/write-warnings.ts:6-16` has no label for `UNIT_SEPARATION_RELAXED`. A grep of `apps/admin` finds no match, and the branch diff does not touch this file. The developer report says "`write-warnings.ts` `UNIT_SEPARATION_RELAXED`", which is wrong.
- `apps/admin/src/pages/event-hub/draw-wizard.tsx:92` ignores the response of `apiFetch(...)`, so the `warnings` returned by generate are dropped even if a label existed.
- The spec (Implementation step 5) requires the label.
- **Fix:**
  - Add `UNIT_SEPARATION_RELAXED: 'Có bảng còn VĐV cùng đơn vị vì đơn vị có nhiều VĐV hơn số bảng.'` to `WARNING_LABELS`. Adjust the wording per H2.
  - In `commit`, use `const response = await apiFetch(...)` and then call `showWarnings(message, warningsOf(response))`.
  - Add a browser case where the mocked commit replies with `{ data: {}, warnings: ['UNIT_SEPARATION_RELAXED'] }` and assert the toast.

### H2. With POT_ORDER + separation, the draw often misses a zero-collision result that is reachable, and the warning then blames unit size
`packages/competition-engine/src/group-pot-unit-allocation.ts:15-23` places one pot at a time with greedy choices, so it cannot plan ahead for later pots. Probes run against the built `dist`:
- **Same shape as the e2e MS fixture** (12 entries, 4 units × 3, 3 seeds, 3 groups, every pot full):
  - 2,400 of 20,000 seeds (12%) end with 2 collisions.
  - A zero-collision allocation exists with pot 1 fixed. Pot by pot: B←u0, C←u1, A←u3; then A←u2, B←u3, C←u0; then A←u1, B←u2, C←u3.
- **Random sweep, full pots:** 17 of 500 are above the floor. Brute force on the 3 small ones (G ≤ 4) found a better allocation in all 3.
- **Partial last pot** (line 18): the targets are `rng.shuffle(groups).slice(0, k)` and are chosen before units are considered. With pot 1 = X in A and one more X in the last pot of 1, the collision rate is 107/300 (1 in 3), while the floor is 0.
- **Fixes I tested that are not enough:** a global same-pot 2-opt swap and an exact per-pot reassignment loop both still fail 8.5% of the MS shape. Both get stuck in a local optimum.
- **Impact:** the switch's copy says entries are split "khi có thể" (when possible), which is false here. The preview shows floor 0 and no alert. Generate then returns `UNIT_SEPARATION_RELAXED`, whose spec copy says "vì đơn vị có nhiều VĐV hơn số bảng" (because the unit has more entries than groups), which is untrue in this case. The same wording is wrong for SNAKE when two seeds of one unit are forced onto the same target: for G=3, tier 3–4 targets C and C. Probe: floor 0, 1 collision.
- **Fix, either way stays deterministic:**
  - (a) Keep the best of K attempts. Run the pots path (and the SNAKE spread) up to K=16 times on the same `rng`, stop early when collisions reach `unitCollisionFloor`, and keep the minimum. The rng call order stays fixed per seed, so replay still works. Cost is 16 × 4 ms.
  - (b) A bounded DFS over pots ≥ 2, with a node cap and the greedy result as fallback.
  - For the partial last pot, pass all G groups as targets. `spreadByUnit` already handles more targets than items, and the group-size multiset stays the same.
  - Separately, return `unitCollisionFloor` next to `unitCollisions` in the generate response and audit. Choose the copy from the result: floor > 0 → "đơn vị có nhiều VĐV hơn số bảng"; collisions > floor → "không tách hết được do hạt giống/nhóm hạt giống cố định".
  - Add a property test for POT_ORDER + separation against brute force on small shapes, or at least assert collisions == floor for the MS shape over many seeds.

## Medium

### M1. Nothing would fail if POT_ORDER separation stopped working
`packages/competition-engine/src/unit-spread.test.ts:92` only checks pot 1 placement and group sizes, and no e2e test generates POT_ORDER + separation. If `allocatePotsSeparated` were reduced to a plain shuffle, everything would still pass.
- The WS e2e (5 of one unit, 4 groups) returns exactly 1 collision without separation in 811 of 2,000 seeds, so it misses a regression 40% of the time.
- The MS SNAKE e2e is the strong check: 0 collisions without separation in only 60 of 2,000 seeds.
- **Fix:** add a POT_ORDER + separation collisions assertion (see H2) and one e2e case using `separateByUnit: true` without a mode.

### M2. When a tier spans two snake rows, two seeds from the same row can land in one group
`group-snake-allocation.ts:32-41,77-79`. Tiers are powers of two, while snake rows have G places. With G=6, ranks 5–8 target {E,F,F,E}, and seeds 5 and 6 share a group in 61 of 200 seeds. That gives E = {5,6} and F = {7,8}.
- This follows the spec literally (tiers by rank), so it is a question for the lead rather than a code bug.
- If ITTF intent is "one seed per group per row", tiers should be cut at row boundaries, e.g. `min(2^k, rowEnd)`.

## Low
- **L1.** `draw-generation.service.ts:58` stores `POT_ORDER` for MAIN and QUALIFYING draws, because of `?? 'POT_ORDER'` and the NOT NULL column. Their summary therefore says POT_ORDER while the preview params say `null`. Harmless; either map the summary field to `null` for non-GROUP kinds or document it.
- **L2.** `draw-planner.test.ts:9-20` replays with the flags omitted, not with `groupSeedingMode: 'POT_ORDER', separateByUnit: false` as the API sends them. The engine treats both the same today. Add one explicit-flags case to `group-allocation-replay.test.ts` so a future `mode ?? 'SNAKE'` default is caught.
- **L3.** `unit-spread.ts:107-112`: if `targets.length < items.length`, `open` is empty, `Math.min()` returns Infinity, and `ties[rng.int(0)]` is undefined, so the destructuring throws a TypeError. Callers cannot hit this today. Add an `if (open.length === 0) throw new Error(...)` invariant guard.
- **L4.** `ENTRY_BRIEF_SELECT` now joins `unit` for every brief: dashboard, exports, match sheets, impact. That is a small extra cost on hot admin reads. Acceptable, or limit it to the draw and group views.
- **L5.** `same-club-groups.ts`: an entry with a unit is no longer compared by club, so a unit entry and a no-unit entry from the same club are not flagged. This is per spec. Mention it in the docs pass.

## Deviations (developer report)
- Pot 1 fixed with POT_ORDER + separation: matches the spec architecture. The report's reason ("unseeded-only POT_ORDER input can exceed the floor" because pot 1 is fixed) is incomplete: greedy pot-by-pot also misses reachable optima (H2).
- `draw-main-from-groups-params.ts` +2 lines: needed for the type; fine.
- New `group-pot-unit-allocation.ts`: a sensible split that avoids an import cycle; fine.

**Status:** DONE_WITH_CONCERNS
**Summary:** Flags-off draws are byte-identical (golden captured first and untouched), and the snake, tier lottery, API, migration and admin plumbing are correct. The generate warning is never shown in the admin (missing label, and the wizard drops the response), despite the developer report. POT_ORDER + separation misses reachable zero-collision draws 12% of the time on the e2e fixture shape, with misleading copy and no test that would catch it.
