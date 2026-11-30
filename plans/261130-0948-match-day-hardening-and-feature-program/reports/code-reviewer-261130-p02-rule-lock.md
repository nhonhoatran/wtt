# Code review — P02 lock match rules once a draw exists — 2026-11-30

Worktree `F:\wtt-wt\p02`, branch `w1/p02-rule-lock` (base `206ec6b`), uncommitted: 12 modified + 4 new files. Read-only review, nothing edited.
**Score: 8.5/10.** The code matches the spec closely and I found no defects in it. The two important items below are gaps in the spec or in older code, not regressions from this change.

## Verification run
| Check | Result |
|---|---|
| DB target | `kamito_tt_w1p02_test` (print-db-target), worktree has no `.env` override |
| e2e: match-rule-lock + sub-events + catalogs + draws | 4 files / 50 tests pass |
| e2e: match-rule-lock (verbose 9/9) + draw-post-publish + match-results + permission-coverage + public-refresh-wiring | 5 files / 50 tests pass |
| `@kamito/api` / `@kamito/admin` typecheck | clean |
| eslint on all 15 changed TS/TSX files | 0 problems |
| `@kamito/admin test` | fail 0 |
| `git diff --check` | clean |
| Copy | all 4 409 messages, the field text and the 3 checklist (b) strings are byte-identical (NFC) to spec/checklist |
| Probes | Prisma 7 `update({data:{}})` is valid (locked path with an all-equal body cannot 500); rc-field-form 2.7.1 submits disabled fields (useForm.js:830-863), so equal values reach the server; tx isolation is READ COMMITTED (only auto-schedule/users use Serializable) |

## Critical
None.

## Important
**I1. The DRAFT path tells users to use a UI action that does not exist (a problem in the spec, also found by ui-verify D1).**
- The API message `SUB_EVENT_HAS_DRAFT_DRAW` (sub-event-rules-lock.ts:21) says "Xóa nhánh nháp ở tab Bốc thăm…". The admin Alert suffix (sub-event-labels.ts:46-50) says the same.
- The draws tab offers only "Bốc thăm lại" and "Công bố" on a draft (draw-action-bar.tsx:76-92). `DELETE /admin/draws/:id` exists (admin-draws.controller.ts:131, `tournaments.delete`), but nothing in apps/admin calls it.
- A redraw keeps the draft, and "Bỏ công bố" returns the draw to DRAFT, so the lock stays in both cases.
- Failure scenario: BTC generates a trial draft with the wrong format, or forgets qualifying. After P02 there is no UI path to fix the sub-event. It cannot be deleted either, because it has entries (`SUB_EVENT_HAS_ENTRIES`). The plan's risk row "for DRAFT, delete and regenerate" is not available.
- Fix, needs a lead/user decision before the first real event:
  - (a) Preferred: add a "Xóa nhánh nháp" action to the draft branch of draw-action-bar. It calls `DELETE /admin/draws/:id?expectedVersion=…` through `useConfirmAction`, is gated on `tournaments.delete`, and invalidates `drawsOverviewKey`. Owner: the draws UI phase. Both strings then stay true.
  - (b) If no such action ships, reword the API message and drop the admin suffix. That changes a Validation Session 1 copy decision, so it needs approval.

**I2. Deleting a format bypasses the format lock (older gap, same B-F1 class).**
- `MatchFormatsService.usage()` (match-formats.service.ts:65-67) counts sub-events only.
- `Round.matchFormatId` and `Draw.matchFormatId` are `ON DELETE SET NULL` (migration 20261113030544 :169,:181).
- Failure scenario: a format used only as a round override (e.g. BO5 finals) is shown `rulesLocked: true` but can still be deleted. The override silently reverts to the sub-event format (`pickMatchFormat`, round-format-view.ts:20). This also hits rounds with OFFICIAL matches, so match validation, amend/reopen and group-standings awards change after the fact.
- Fix: about 3 lines in an owned file. `remove()` already loads `_count` (catalog-crud.ts:133):
  ```ts
  rounds: () => tx.round.count({ where: { matchFormatId: row.id } }),
  draws: () => tx.draw.count({ where: { matchFormatId: row.id } }),
  ```
  - Add `rounds: 'vòng đấu'` and `draws: 'nhánh đấu'` to `DEPENDANT_LABELS` (confirm-action-button.tsx:6-8, not P02-owned). Without them the raw key shows.
  - e2e: DELETE a format that is only a round override → 409 `IN_USE`, `dependants.rounds: 1`. catalogs.e2e-spec.ts:171-172 uses `toMatch(/IN_USE|IS_DEFAULT/)`, so it stays green.
  - Or file it as a follow-up.

## Medium
**M1. The modal's lock source can arrive late (same as ui-verify N1).**
- While the overview is pending, `draws` is undefined (sub-events-tab.tsx:86), so controls are enabled and the default-fill effect runs (sub-event-format-fields.tsx:19-26).
- Failure scenario: a legacy GROUP_KNOCKOUT row with a null rule gets the default filled in. Then the overview lands, `locked` turns true, and the control shows the default while disabled. Save returns 409 `fields.groupScoringRuleId` on a control the user cannot revert; only "Hủy" helps. The same thing happens when a focus refetch locks the modal after the user edited a rule field.
- Fix: pass `drawsLoading={overview.isPending}` and use `disabled = drawsLoading || locked`, which also stops the fill while pending. Show the Alert only when draws exist, and keep fail-open on overview error. When `locked` turns true, call `form.resetFields(['format','matchFormatId','groupScoringRuleId','hasQualifying'])`.

**M2. No regression test guards the edit ‖ generate race.** That race is the reason for the lock order (sub-events.service.ts:111-115).
- Fix: add a new spec, `match-rule-lock-race.e2e-spec.ts`; the current spec is at 188 lines. Use the gate pattern from admin-registrations-concurrency.e2e-spec.ts:60-90:
  1. A prisma tx runs `lockSubEvent` and `draw.create`, then waits on a gate.
  2. Fire PATCH `{matchFormatId: other}` and assert it has not settled after about 600 ms.
  3. Release the gate. Expect 409 `SUB_EVENT_HAS_DRAFT_DRAW` and the row unchanged.
- This fails on HEAD: the update blocks on the row lock and then writes, returning 200.

**M3. Test coupling and gaps in match-rule-lock.e2e-spec.ts.**
- Test 7 depends on test 2's WS draft (`:145`). Test 8 depends on tests 1 and 6 (`:158-159`). Running one test with `-t` breaks them.
- Missing: a mixed-body 409 check proving nothing is written (`{name, matchFormatId: other}` → name unchanged).
- Missing: a real `rankingListId` change on a locked row. Test 4 sends `null`, which is equal to the stored value.
- Test 2's title says it "names the draft hint", but only the code is asserted (`:83`).
- The `draws: true` count has no test. Nothing sets `Draw.matchFormatId` today.
- The known deviation in test 7 (Draw and Round built with prisma) is acceptable: `_count.rounds` does not depend on how the row was made or on draw status, and the round PATCH goes through the real API.

## Minor / nits
- DRY: the `Object.fromEntries(changed.map…)` builder appears 3 times (sub-event-rules-lock.ts:12, match-formats.service.ts:26, group-scoring-rules.service.ts:26), and the catalog field text twice. Move a `lockedFieldErrors(changed, text)` helper into rule-catalog-lock.ts.
- sub-event-rules-lock.ts:47-49 returns `Record<string, unknown>` typed as `SubEventUncheckedUpdateInput`, which is a type hole. The loop is justified because the shared eslint config has no `ignoreRestSiblings`. A small typed `omit` would keep the Prisma type.
- sortable-list-field.tsx:60: `cursor: 'grab'` overrides the disabled cursor. Use `cursor: disabled ? undefined : 'grab'` (ui-verify D3).
- The two catalog forms take different props for the same thing: group-scoring-rule-form.tsx:39/116 passes `record` plus a redundant `isDefault`, while match-format-form.tsx:26/72 passes `rulesLocked`. GSR `LOCKED_FIELDS` (:20) lacks the `as const` that MF has.
- Comments: the harmless race (a format edit ‖ the first draw or a round override, where no match is played yet) and the residual legacy default-rule fallback are written only in the plan. A one-line comment next to `include` in both catalog services would help.
- Copy: "chọn ở tab Bốc thăm" only holds for bracket rounds. `RoundFormatSelect` is rendered only in admin-bracket-view.tsx:97, not for group-stage rounds (ui-verify C2). This is for a person to settle.
- Process: test-results/261130-w1-p02 has no recorded HEAD run of the F tests. By reasoning, every F test (2, 3, 5, 6, 7, 8, 9 and the admin unit test) fails on HEAD. Also, `api-lint.log` there is stale: its 4 errors come from an earlier destructuring version, and the current lint is clean.
- ui-verify D2 (`overallDrawState`): `subEventRulesLocked` was required by the spec (step 5) and is unit-tested. Changing it is optional.

## Checked and correct
- **Lock:** the order (SubEvent row `FOR UPDATE`, then re-read, then the draws query, all in one tx) matches draw generation. `draw-generation.service.ts:63` is the only Draw creator, and every draw writer takes the SubEvent lock first. Under READ COMMITTED the race is closed. `markRankingDirty` re-locks the same row; that is re-entrant and creates no new deadlock cycle.
- **Values vs presence:** values are compared, not presence. `matchFormatId: null` against a stored id gives 409, as specified. Rule fields are dropped from the write on locked rows, so legacy null rules are never re-resolved (test 5).
- **Editable fields:** name, nameEn, order, maxEntries and rankingListId stay editable.
- **Catalog check:**
  - It runs on the prepared data, including the COUNT_PLAYED_ONLY normalisation, with a fresh `_count` inside the tx after `lockDefault`.
  - Catalog updates are serialised by that advisory lock, so two "null → policy" edits cannot both pass.
  - `withdrawalPolicy` null → value is allowed; value → null or another value gets 409.
- **Error contract:** 409 bodies carry `{code, message, fields}` and pass through the unchanged filter. `fields` keys match the form names. Messages are Vietnamese and match the spec.
- **Unchanged pieces:** no controller, route, permission, migration, filter or error-mapper changes. Only the `rulesLocked` boolean leaves the server; `_count` is stripped.
- **Admin:**
  - Every rule control is disabled with its label and extra kept. The save button stays.
  - The Alert sits above `<Form>` in the modal and is the first child inside the form on catalog pages, with `token.margin`.
  - The default-fill is skipped when disabled. The tiebreaker list is fully inert (no listeners, buttons disabled, add-select hidden as specified).
- **200 lines:** every changed file is under 200; the largest are sub-events.service 188 and the spec 188.

## Safe to commit?
Yes. Nothing in it is a regression, and every suite I ran is green.
- I1 needs a decision: either schedule the delete-draft action, or reword both strings before release.
- I2 and M1 are small and worth doing in this phase if the lead agrees on scope. M2 and M3 can follow.

## Unresolved questions
1. I1: should the delete-draft action be added, and by which phase, or should the copy change?
2. I2: should format delete be hardened in P02 (an owned file) or as a follow-up? `DEPENDANT_LABELS` belongs to another owner.

**Status:** DONE_WITH_CONCERNS
**Summary:** The lock is correct and race-free, it matches the spec, and all suites are green. Two gaps sit outside the implementation: the DRAFT path tells users to use a draft-delete action that does not exist, and a format can still be deleted out from under a round override.
**Concerns/Blockers:** I1 needs a lead/user decision before the first real event; I2 is an older bypass that is cheap to close now.
