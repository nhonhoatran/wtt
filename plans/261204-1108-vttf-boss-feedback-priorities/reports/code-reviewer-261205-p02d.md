# Code review — phase 02d (DQ-loss points + automatic lot), branch v2/02d

Scope: `git diff main...v2/02d` (8 commits 686678a..7d18365, 31 files, +708/-35). Read-only.
Verified: new e2e + concurrency e2e re-run green (12/12); scratch engine probe (adjacent blocks, zero-match group, DRAW_OF_LOTS position, withdrawn in block, partial manual); `_test` DB: applied checksum == file sha256, CHECK def exact, `GroupScoringRule_single_default` intact; drift script exit 0 but **0 groups checked** (vacuous).

## Critical
None.

## High
None.

## Medium
**M1 Lot ranks now drive ranking points (cross-feature, undocumented).** `apps/worker/src/ranking/load-sub-event-results.ts:60-90` reads stored `rank`; `packages/ranking-engine/src/stage-reached.ts:37` maps it to `GROUP-${rank}` when `groupStageByRank`. Before: a non-advancing unbreakable tie (e.g. places 3-4, advance 2) kept a shared rank because `MANUAL_TIEBREAK_PENDING` only gates advancing places (`group-qualifier.service.ts:51-57`), so both got equal ranking points. Now the seeded lot gives one `GROUP-3` and the other `GROUP-4` points. Probably intended (ITTF lot fixes final position), but BTC should confirm and docs-manager should note it.

**M2 Lot cannot be overridden from the admin UI.** `group-card.tsx:37` and `manual-tiebreak-modal.tsx:27` use only `needsManualTiebreak` rows; the lot clears that flag (`group-standings-calculator.ts:132`). The spec says "a valid manual order still wins over the lot" — true in the engine and via raw `PATCH /groups/:id/manual-ranks`, but no button. Either accept (opt-in rule) or offer "Xếp tay" for `byLot` rows.

## Low
- **L1 Group with no live matches counts as complete → lot over everyone at 0 points.** `group-standings-calculator.ts:111-113`. Probe: 3 members, all matches voided → `A:r1 LQ, B:r2 LQ, C:r3 L`; 2 members, one withdrawn, match voided → withdrawn shown rank 1 "Bốc thăm". Reachable via VOID_ALL withdrawals. Was manual-pending before; acceptable, but the public mark on withdrawn rows looks odd.
- **L2 DRAW_OF_LOTS not last → lot skips later criteria.** `resolveTie` stops at DRAW_OF_LOTS (`tiebreak-resolvers.ts:91-94`). Probe with `['DRAW_OF_LOTS','GAME_RATIO',…]`: a tie GAME_RATIO would separate (A ahead) gets lot-ordered at random. This was existing manual semantics, but now it is automatic. Suggest a 422 when `autoDrawLots` is on and DRAW_OF_LOTS is not the last criterion, or a hint in the form.
- **L3 422 before 409 on a locked rule.** `group-scoring-rules.service.ts:65-69` runs before the lock assert (75-79). PATCH `{autoDrawLots:true}` on a locked rule without the criterion returns "add criterion"; after the user adds it, the response is 409. Same order as the existing awardedGamePoints check.
- **L4 Audit payload (deviation).** It is a flat `[{entryId, rank}]`, not `[{entryIds, fromRank}]`, so adjacent lot blocks merge. Re-entry still works (manual ranks accept several blocks). `before.lots` comes from `findMany` without `orderBy` (`group-standings.service.ts:110`), so it is unordered; sort by rank. The extra `group.findUniqueOrThrow` duplicates data compute already loaded.
- **L5 `group.autoLot` with `lots: []`.** It is written when a lot is cleared (manual override, reopen), next to `group.manualRanks`. The label "Bốc thăm tự động…" reads oddly for a clear. Cosmetic.
- **L6 Best-placed table gets the new mark too.** `StandingsRowCells` is shared (`best-placed-standings.tsx:41`), so best-placed lot rows now show "Bốc thăm" beside the rank. Only when final (engine `byLot = final && tied`), so it is harmless, but it is a visible best-placed change that is not tested or mentioned.
- **L7 Drift script (deviation).** `scripts/check-group-standings-drift.mjs:44` runs `new GroupStandingsService()`. It works only because `compute` never touches `this.audit`; any future `recompute` there throws a TypeError. Pass a stub `{ record: async () => {} }` or add a comment. The `_test` run checked 0 groups, so "no drift" is unproven.
- **L8 Legacy default-rule fallback is unlocked.** See the residual comment at `group-scoring-rules.service.ts:47`. Toggling the new fields on the default rule changes live legacy sub-events (null rule) at the next recompute. This is pre-existing, but the change adds a new lever.
- **L9 Seed secrecy claim is inaccurate.** `randomSeed` is in draw audit rows (`draw-view.ts:24-27`) and in the writer draw view. Anyone with audit-read can predict lots. This is the same model as best-placed; it is informational only.
- **L10 Test gaps.** Missing tests:
  - Engine: adjacent lot blocks. The probe confirmed correct behaviour: `A1 B2 | D3 C4`, separate keys.
  - API: audit on reopen/amend, manual override of a lot, a team-tie group with lots.
  - The "defaults" e2e only reads column defaults.

## Verified OK
- Migration is add-only: 3 ADD COLUMN plus CHECK. Existing rows are NULL/false and pass. No DROP INDEX. Rollback block is present. 02a `130000` sorts before 02d `130100`.
- `pointsDisqualifiedLoss != null` fallback is exact. Tie-level DISQUALIFIED goes through the same `scoreMatch`; rubbers map DQ→RETIRED as before.
- Lots run only when the group is complete, the key is present, `autoDrawLots === true` and DRAW_OF_LOTS is in the criteria; the key is fixed regardless of input order (`seed:lot:code:firstPosition:sortedIds`).
- Manual ranks win over the lot. Partial manual ranks fall back to the lot. Withdrawn entries are skipped for `qualified`.
- `place()` uses a fresh `compute` with the same key, so it matches the stored rows. Best-placed sees `needsManualTiebreak=false`, so it counts the group as decided.
- `LOCKED_FIELDS` compare via JSON (null-safe). The 422 is checked against the merged row on PATCH.
- Audit is written in the same tx under group locks. It rolls back with INVALID_MANUAL_RANKS. Signature diff means a re-run recompute writes no audit (e2e-proven). The audit holds no seed (e2e-proven).
- Public `byLot` has a single producer. Revalidation uses the existing recompute callers' tags. Old cached payloads (no `byLot`) render falsy.
- Seed ITTF rule: DRAW_OF_LOTS present, unfinished=0 and DQ=0 per lead decision, created only if missing by name.
- 7d18365 strings are identical to 02a's, so the merge should be clean either way; dropping it after 02a is also fine.

## Score: 8.5/10

## Unresolved questions
1. Should lot-separated ranks award different `GROUP-n` ranking points (M1)? This needs BTC sign-off.
2. Is an admin UI override of a lot wanted, or is "turn the switch off" the answer (M2)?
3. Should `autoDrawLots` require DRAW_OF_LOTS to be the last criterion (L2)?

## Re-check (fix commits 81a5adf, 9a2494a, 3e364b2, 8ac0af2, dcd3a94)

`group-tiebreak-lots.e2e-spec.ts` re-run on the p37b env: 9/9 pass. A scratch engine probe checked the override of a second block.

### Verified fixed
- **L1:** `contributions.length > 0` (`group-standings-calculator.ts:113`). A fully voided group stays manual, and there is a test for it. A group with any counted result still lots its 0-point blocks, which is fine.
- **L2:** an extra 422 when `autoDrawLots` is on and DRAW_OF_LOTS is not the last criterion (`group-scoring-rules.service.ts:70-72`). It is checked on the merged row. e2e covers POST with lots on (422) and with lots off (201). The seed rule already ends with DRAW_OF_LOTS. The 422-before-409 order (L3) is unchanged and acceptable.
- **L4:** `before.lots` is now sorted by rank.
- **L7:** the drift script gets an audit stub with a comment.
- **L10:** the adjacent-block engine test asserts per-block keys (`k:1:A,B`, `k:3:C,D`).
- **Client:** the best-placed lot mark is masked while the table is provisional, and there is a space before the badge. Both are tested.
- **Admin Tag:** a11y fix (`role="note"` + `aria-label`).
- **M2, partly fixed:** the new e2e shows manual ranks override a lot. `byLot` clears and there are 2 `group.autoLot` audits (the second with `lots: []`) and 1 `group.manualRanks`.

### Modal range logic (`manual-tiebreak-modal.tsx` `tieRanges`)
- Open ties group by equal shared rank. Lot runs group by consecutive ranks with equal `matchPoints`. Validation runs per range. Rows that need a manual tiebreak and lot rows cannot coexist, because `lotsEnabled` applies to the whole group. Correct for the normal cases.
- **Known limit (accepted, Low):** two adjacent lot blocks with equal points show as one range ("hạng 1-4"). An order inside each block saves. A cross-block order gets the generic `INVALID_MANUAL_RANKS` message. The client cannot tell the blocks apart without block ids from the API, and this case is rare (a points tie split into two still-tied sub-blocks). A later fix could expose a block index, or name this case in the message.
- **No browser/unit test for `tieRanges` or the "Xếp tay" Alert.** Low, but this is the logic most likely to regress.

### NEW — High (merge blocker): overriding one block silently drops another block's manual order, which then goes to the lot
`PATCH /groups/:id/manual-ranks` replaces **all** manual ranks of the group (`group-admin.service.ts:38-47`). The modal sends only the rows that need a tiebreak or are lot-decided (`tieRanges` filter). Rows that already hold a valid `manualRank` are left out, so their manual ranks are erased. In a finished group with lots on, that block is then re-ordered by a random lot. The response is 200, with no rejection and no warning.

How a group gets a manual block and a lot block at the same time:
- (a) BTC orders a provisional tie before the group finishes, or
- (b) BTC overrides a lot (every lot row becomes manual), then an amend changes only the lower block, which ties again and goes to the lot.

Probe: 4-player group, advance 1. Stored manual {B:1, A:2}, and C/D lot-decided at 3-4. Saving the modal for C/D (body {C:4, D:3}) gives `A:r1 lot, qualified` for 3 of 4 keys. **The qualifier flips from B to A** because of an action on a different block. The modal text promises the opposite: "mỗi nhóm giữ nguyên các hạng của nó".

This existed before for open ties, but there the dropped block became pending again: visible, and it blocked placement. With lots on it now resolves silently.

Fix (one line, client): in `submit`, merge in the stored manual ranks of rows outside the modal:
```ts
const kept = Object.fromEntries((group.standings ?? []).filter((r) => r.manualRank !== null && !tied.some((t) => t.row.entryId === r.entryId)).map((r) => [r.entryId, r.manualRank]));
const ranks = { ...kept, ...Object.fromEntries(tied.map(({ row }, i) => [row.entryId, values[i]])) };
```
Alternatively, make the API merge stored manual ranks of blocks the body does not touch. Add an e2e: manual block plus lot block, override the lot block, and assert the manual block is kept.

### Still open
- **M1** (lot ranks drive `GROUP-n` ranking points): needs the owner's decision and a docs note. Not a code blocker.

### Updated score: 8/10 until the High is fixed; 9/10 after the fix and its e2e.
Merge blockers: the High above. After 02a lands, also drop 7d18365 or let the identical hunks auto-merge.

**Status:** DONE_WITH_CONCERNS
**Summary:** The L1, L2, L4, L7 and L10 fixes and the client/admin UI fixes are correct, and the lots e2e passes 9/9. The new lot-override modal drops other blocks' manual ranks (replace-all API), so in a finished group a lot can silently re-decide a qualifier. Fix that before merge. M1 is still waiting on the owner.

## Re-check 2 (7d68fb7)

New e2e `group-tiebreak-lots-manual-block` on the p37b env: 3/3 pass. Admin unit test `manual-tiebreak-payload.test.mjs`: 3/3 pass.

`manualRanksPayload` sends every shown row's edited rank, plus the stored `manualRank` of each row that is not shown and has a non-null `manualRank`.

Cases checked:
- **Rows with a null `manualRank`** are left out, as they should be. Lot rows and rows still needing a tiebreak always store null, so they never leak in as stale ranks.
- **Rows in another open tie** are listed by the modal (`tieRanges` includes rows that need a tiebreak), so they are edited and sent, not kept.
- **Rank collisions:**
  - A kept rank equals that row's current rank, inside its own block's positions. Engine blocks have disjoint positions, and the modal only allows ranks inside each shown range. So a kept rank cannot collide with an edited one.
  - If an entry is both shown and stored, the edited value wins.
  - A stored `manualRank` is always valid at the current version: recompute writes null for manual ranks that are no longer valid. A stale view is rejected by `expectedVersion` (409).
- **Side benefit:** the older case (a manual block plus a new open tie) no longer drops the first block back to pending.
- **Tests:**
  - The e2e reproduces the 4-player scenario with a hand-built full payload and pins the API's replace-all contract.
  - The unit test proves that the client function builds that full payload.
  - No browser test drives the modal end to end. Low.

**Final score: 9/10.** Merge blockers: none in the code. Before merge:
- **Order:** after 02a lands, drop 7d18365 or let its identical hunks auto-merge.
- **M1:** still needs the owner's decision and a docs note.
- **Accepted Low:** two adjacent equal-points lot blocks show as one range in the modal.

**Status:** DONE
**Summary:** 7d68fb7 fixes the High. Overriding one block now keeps the stored manual ranks of the other blocks, with no collisions and with version protection. The new e2e and the unit test pass. No code blockers remain; M1 still needs the owner's decision.
