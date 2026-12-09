# Code review — phase 08 lane F: unit table rule options (2026-12-08)

Range `main..v8/08f` (8fa2cf2..2aad45e), 30 files, +673/-47. Spec: phase-08 item 4; context phase-06a.

**Score: 8.5/10 — READY after the two Medium fixes (small, engine-only); no High.**

## Verified
- Defaults = old numbers: `usableUnit` with `includeHidden` undefined/true and no fallback equals the old filter; `counted` loop is index-based when nothing is skipped; sort unchanged. API e2e `ranking-unit-table`, `public-unit-rankings` unchanged and green.
- ONCE_PER_UNIT: group `entryId|unitId` with 2+ players, higher points counts, loser rows `counted:false`, take no Top N slot (`eligible` counter), partner keeps points from other entries; mixed-unit pair counted per unit; singles (1 player per entry) and MANUAL rows (no entryId) untouched.
- Kind fallback: one unit per row, no double counting; stint of filtered kind at `earnedAt`.
- Options frozen on `RankingSnapshot` at draft build; `RankingSnapshot_immutable_guard` is whole-row (`OLD.status = 'PUBLISHED'` blocks any UPDATE), so new columns are covered.
- `resolveUnitRule`: aggregation null → list; aggregation set + new cols null → defaults (as accepted by lead). e2e covers both.
- Public contract additive (4 new fields); vi/en keys added; client sentence only for non-default options.
- Migration add-only, `NOT NULL DEFAULT` on list (no rewrite on PG11+), nullable on snapshot; rollback order columns → type → `_prisma_migrations` correct.
- Admin form: fields only with switch on, fallback only with a kind, Top N prefill only when `unitTopN` empty (onChange, not on load).
- Files all < 200 lines (max `snapshot-preview-page.tsx` 193).

Runs: ranking-engine vitest 69/69; shared `ranking-unit-table.test.ts` 5/5; API e2e (`_test` = `kamito_tt_w1p36c_test`) `ranking-unit-rule-options`, `ranking-unit-table`, `public-unit-rankings`, `ranking-snapshot-immutability` 35/35; `tsc --noEmit` api + worker clean. Scratch probe (engine) confirmed M1, M2, L1.

## High
None.

## Medium
**M1 — Kind fallback also fires for a hidden entry unit of the right kind, moving its points to another unit.** `packages/ranking-engine/src/unit-snapshot-builder.ts:59`. The gate is `!usableUnit(...)`, which is also false for a hidden unit when `includeHidden=false`. Probe: kind `CLUB`, `kindFallback=true`, `includeHidden=false`, entry unit hidden club X, player stint club Y → row goes to Y (`[["y",40]]`, unattributed 0). Spec: fallback only when the entry unit is *another kind*; hidden → unattributed.
Fix: gate on kind only:
```ts
const entryUnit = input.units.get(unitId);
if (rule.kindFallback && rule.kind !== null && row.entryUnitId && entryUnit && entryUnit.kind !== rule.kind) { ... }
```
Add an engine case (hidden same-kind entry unit + fallback on + includeHidden off → unattributed 1).

**M2 — "Equal points → first by name" uses the default locale, not Vietnamese order.** `packages/ranking-engine/src/unit-pair-counting.ts:27` `localeCompare` with no locale; the rest of the engine uses `new Intl.Collator('vi')` (`competition-rank.ts:12`). Probe: `'Đa'.localeCompare('Dz') = -1` but vi = `1`; `'Ăn'` vs `'Az'` same flip. Doubles partners usually get identical points from one result, so the tie rule decides most pairs; result also depends on the worker host ICU locale.
Fix: reuse a `vi` collator (export the one in `competition-rank.ts` or a local `new Intl.Collator('vi')`), add a test with `Đ`/`D` names.

## Low
**L1 — Not-counted partner can be listed above the counted one.** `unit-snapshot-builder.ts:95` sorts contributors by points then playerId; on a tie the "Không tính" player shows first when its id sorts lower (probe: `p1 counted:false` before `p2 counted:true`). Frequent given equal pair points. Fix: tie-break `|| Number(b.counted) - Number(a.counted)` after the `counted` loop (sort after marking), or put skipped players after eligible ones at equal points.

**L2 — Client treats a missing `includeHidden` as "off".** `apps/client/src/app/[locale]/rankings/[listCode]/units/page.tsx:50` `data.includeHidden ? null : ...` prints "Hidden units are not ranked." if the API payload lacks the field (deploy skew, stale cache entry from before the deploy). Fix: `data.includeHidden === false ? r.units.ruleHiddenExcluded : null`.

**L3 — JSDoc moved onto the wrong function.** `apps/admin/src/pages/ranking/snapshot-preview-page.tsx:22-24`: "Keyed by id so a different snapshot…" now sits above `unitRuleNotes`; its own comment follows. Move `unitRuleNotes` above line 22. Also `unitRuleNotes(snapshot)` is called twice in render (164-165); compute once.

**L4 — vi copy ambiguity.** `apps/client/src/i18n/vi.json:560` "…được tính cho đơn vị cùng loại mà VĐV thuộc…": "cùng loại" with what is unclear; en says "of the filtered kind". Suggest "…được tính cho đơn vị thuộc loại của bảng mà VĐV tham gia tại thời điểm đạt điểm."

**L5 (informational, pre-existing 06a) — MANUAL rows under a kind filter.** `unit-table.ts` `attributeLedgerUnit` takes the first covering stint of any kind; a player with overlapping PROVINCE + CLUB stints gets manual points unattributed under a PROVINCE filter even with fallback on (fallback needs `row.entryUnitId`). Matches the spec wording ("entry's unit is another kind"); note for owner if manual points matter.

**L6 — Stale fallback value.** Clearing "Loại đơn vị" unmounts the fallback switch; the stored `unitKindFallback=true` stays and is frozen/served with `unitKind: null`. All readers guard with `kind !== null`, so harmless; optional: send `unitKindFallback: false` when kind is cleared.

## UI consistency (checklist p06a)
- Admin form: new fields follow the block pattern (plain `Form.Item` label + `extra`, `Switch valuePropName="checked"`, choice of 2 = `Radio.Group options`, sentence case, Vietnamese). Shown only when switch on; fallback only with a kind. Order: after "Loại đơn vị", inside the unit block. OK.
- Create defaults: switch off, ALL, no N; new options in `initialValues` match DB defaults. OK.
- Snapshot preview: extra `Descriptions.Item` only when unit rows exist and options differ; column layout unchanged. OK.
- Client: options appended inside the same `p.intro` (rule → options → attribution); no new CSS, no new keys outside `rankings.units`. Empty options leave a double space, collapsed by HTML. OK.
- Not run: browser/Playwright (per instruction); dev reports admin browser 7/7.

## Edge cases scouted
- Snapshot built between `130101` and `140000` → defaults (accepted). Snapshot with no rule → live list.
- `kindFallback` on loads stints for every ledger player (needed); unit lookup grows to all stint units. Bounded per list; perf e2e green per dev.
- Draft rebuild after an option change: no dirty mark on option edit (same as 06a aggregation change); takes effect at next draft build as documented.

## Recommended actions
1. M1 fix + engine test.
2. M2 vi collator + test.
3. L1, L2, L3 (one-liners). L4 copy if owner agrees.

## Unresolved questions
- Owner: under ONCE_PER_UNIT, when pair points tie (the usual case), is Vietnamese alphabetical order of full name the intended "first by name"? (Assumed yes.)

**Status:** DONE_WITH_CONCERNS
