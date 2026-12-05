# Code review — P38b admin roster UX and team-entry contracts

Branch `w8/p38b` (worktree `F:/wtt-wt/p38b`), range `ce62637..dd65b5d` (bb47bb4 race fix, dd65b5d admin UX). HEAD = dd65b5d, so there are no extra commits. Judged against `phase-38b-…md` and parent phase-38 reqs 3, 6, 7 (admin), 9 and the roster UX list.

## Verdict
Score **8.5/10**. Approve. Nothing Critical or High. One Medium: a second kind-shaped rule is still read outside the transaction. The rest are Low.

## Checks run (phase env `261130-w1-p33b/test.env`, `_test` guard)
- `turbo lint typecheck` api + admin: 9/9 OK.
- API e2e: the new spec plus kind-guards: 11/11. Regression (tie-rows-cleanup, sub-event-guards, tie-scoring-policy, cache-tags-coverage, permission-coverage, sub-events): 42/42. catalogs, catalog-revalidation, team-entries: 30/30.
- Admin browser: team-roster, sub-event-count-title, tie-sheet-best-of-seven: 12/12.
- **Mutant probes** (scratch spec with `vi.mock` of `discipline-kind-lock.js`; no tree edits):
  - A: `lockDisciplinesKeyShare` set to a no-op. The reverse race goes red with `[201] ≠ [422 TEAM_FORMAT_REQUIRED]`. The FK check of the INSERT does wait on the holder's FOR UPDATE, but the in-tx `assertTeamRules` has already read the stale kind before that wait. So the explicit KEY SHARE lock before the re-check is what makes the fix work.
  - B: `lockDisciplineForKindChange` set to a no-op. Both race tests go red with "no backend became blocked" after about 15 s each. The held transaction was released cleanly and the suite did not hang.
  - Both race tests are red without the fix. One correction to the dev report: on main, test 2 fails on the status (201), not on "no backend became blocked".

## Focus answers
1. **Race fix.**
   - Correct. `prepare` takes FOR UPDATE only when the kind changes; the catalog's NO KEY UPDATE is still taken first. The upgrade cannot deadlock, for three reasons:
     - two kind changes serialise on NO KEY UPDATE;
     - an inserter that already holds KEY SHARE re-takes it for its own FK check without waiting;
     - no transaction holds a sub-event lock and then asks for a discipline lock.
   - Lock order discipline → sub-event fits the 31b contract (sub-event → entry → match).
   - Sub-event inserts: grep finds only `create` and `bulkCreate` in the API. Everything else is seed or worker fixtures. Discipline kind writes go only through `CatalogCrudService.updateTx` → `prepare`.
   - The 409 `DISCIPLINE_IN_USE` and 422 codes and copy are unchanged. The runner is READ COMMITTED, so each statement after a lock wait sees the committed kind.
   - The `update` path is safe: its sub-event already exists, so the kind is frozen.
   - Still outside the transaction: `assertRankingListFits` (see M1).
2. **Race tests.** They wait on `pg_blocking_pids`, not sleeps (25 ms poll, 15 s deadline). The holder is always released and awaited in `finally`. Timeouts are 45 s for the transaction and 60 s for the test. There is one hang path (L1).
3. **Req 6 matrix.** The pin matches the recorded policy; it is not pinning a mismatch.
   - Req 6's `entry.update` / `team.update` are cache-tag mutation names. They come from the 31b I7 lead decision: rename uses `team.update`; roster and captain stay on `entry.update`. The test pins exactly that in `ROUTE_TAG_RULES`.
   - Permissions: all five routes need `tournaments.update` (`admin-teams.controller.ts:19-43`). `PERMISSION_MATRIX` gives RESULTS_OPERATOR, UMPIRE and CHIEF_REFEREE only `tournaments: READ_ONLY`, so 403 is correct.
   - This also matches the 31b spec ("RESULTS_OPERATOR → 403 on roster writes") and the W7 read-only dialog.
4. **Cross-draw.** It really uses a second draw: the fixture creates a QUALIFYING draw, and the test asserts the draw ids differ.
   - The test would catch both an "all ties of the entry" cleanup and an "any started rubber of the team" refusal. It asserts the lineup count and LIVE status in the other draw and that side1 is unchanged.
   - The fixture's QUALIFYING draw on a TEAM sub-event is an impossible state through the API. The spec allows it.
   - Tie-v1: `team-tie-scoring-policy.e2e-spec.ts` is not in the diff and passes.
5. **Admin UX.**
   - Esc is handled on the inner rename `Flex` with stopPropagation. The dialog stays open, the draft is dropped and focus returns to "Đổi tên đội", so a second Esc closes the dialog (browser test proves it).
   - "Bỏ đội trưởng" shows only when `!readOnly && isCaptain`. `readOnly = !canUpdate`, which is `tournaments.update` and the same gate as the API. It has an aria-label with the name and is disabled while saving.
   - The full line has role=status and tabIndex=-1. It takes focus only on the not-full → full transition. Its focus is applied to the antd Text span (test proves it).
   - The `sub-events-tab.tsx` one-liner is safe: `data` is non-null after the guard at :39. No other 38x or VTTF phase claims that file.
6. **Project rules.**
   - No existing code was deleted; the old pre-transaction checks stay as fast paths.
   - The phase requires no switch.
   - All touched files are under 200 lines (largest: test 183, sub-events.service 182).
   - No new dependency and no secrets. `match-sheets-print.module.css` is untouched because the best-of-7 test is green.

## Critical
None.

## High
None.

## Medium
**M1. `assertRankingListFits` still reads the discipline kind outside the transaction.**
- Where: `apps/api/src/modules/sub-events/sub-events.service.ts:44` (create) and `:66` (bulkCreate).
- Race: a concurrent SINGLES↔DOUBLES kind change commits while the create waits on the new KEY SHARE lock. The in-tx `assertTeamRules` passes, because neither kind is TEAM. The sub-event is then created with a ranking list of the other kind, which breaks the invariant that `assertRankingListFits` exists for.
- A change to TEAM is caught (`TEAM_RANKING_NOT_SUPPORTED`), so only singles↔doubles is exposed. The window is tiny and kind changes are rare. The spec only named `assertTeamRules`, but req 3's intent ("kind change must not race a new entry") covers this.
- Fix (one line each): after `lockDisciplinesKeyShare`, add
  `await assertRankingListFits(tx, body.rankingListId, [item!.disciplineId]);`
  in `create`, and the `body.defaults.rankingListId, disciplineIds` variant in `bulkCreate`.

## Low
- **L1 `apps/api/test/support/held-transaction.ts:39-44`.** If `prisma.$transaction` never starts (maxWait 10 s exceeded on a busy pool), the callback never runs. `failed` is never called, so `await started` hangs until the 60 s test timeout. Use `holder.catch(failed)` instead of `holder.catch(() => undefined)`.
- **L2 `discipline-kind-lock.ts:20-22`.**
  - The lock query ignores a missing row. If the discipline was deleted between `resolveItems` and the transaction (delete is allowed, since there is no sub-event yet), `assertTeamRules` sees no kinds and passes, and the INSERT fails with FK P2003, which is not mapped. This is the same as before the phase.
  - Optional fix: return the locked count and throw the `resolveItems` 422 ("Nội dung thi đấu không tồn tại hoặc đã ngừng dùng"). `isActive` is not re-checked in the transaction either (pre-existing).
- **L3 `team-entry-contracts-w8.e2e-spec.ts:136-146`.**
  - After the forbidden requests, the RBAC test asserts members and name but not `captainPlayerId === null`. It also does not check that no extra team entry exists (the forbidden POST team-entries).
  - A guard that wrongly let the captain PUT or the create through would still be caught by the 403 status array, so this only weakens the "change nothing" half of the test name.
- **L4 `team-rename-form.tsx:44-56`.** Esc (like "Hủy" before it) can cancel while a save is in flight.
  - The request still lands, so the rename is applied although the user "cancelled".
  - If the save is refused, `setFeedback(refused)` runs after the cancel, and the stale error shows the next time the form opens.
  - This is pre-existing for "Hủy"; Esc adds a second path. Possible fix: ignore Esc while `saving`, or clear feedback when the form opens.
- **L5 `team-roster-rows.tsx:47-51`.**
  - After "Bỏ đội trưởng" succeeds, the button unmounts and focus falls to `body`. The next Esc then does not close the dialog, which is the problem the rename refocus solves.
  - This is the same as the existing "Đặt làm đội trưởng". Consider focusing the row's "Đặt làm đội trưởng" link (W8 a11y follow-up).
- **L6 IME.** The Esc handler does not check `event.nativeEvent.isComposing`. With a composing Vietnamese IME, Esc both ends the composition and cancels the rename. This is minor; antd's own Modal Esc behaves the same.
- **L7 Best-of-7 test coverage.** It uses only FIVE_SINGLES rubber labels and short team names. A doubles format label ("BC – YZ") or a long club name is the realistic overflow case at 7 game columns. Consider a second case with `DOUBLES_FIRST_FOUR_SINGLES` labels and a ~40-character team name.
- **L8 Copy.** The hint under the sub-event table still says "Bấm số VĐV/cặp…" when the column reads "Số VĐV/cặp/đội". The checklist leaves it on purpose; flag it for copy review.

## Positive
- The lock helper header documents both orders and the lock order, and it is small (23 lines).
- Race tests use real HTTP waiters, real lock observation and guaranteed release; the mutants prove they discriminate.
- The UI follows the checklist exactly: no new tokens, the aria-label pattern is copied from the sibling link, and focus is not stolen when the dialog opens already full.

## Unresolved questions
1. M1: fix in 38b, or hand it to VTTF 02e, which edits `sub-events.service.ts` next?
2. Should roster writes on a WITHDRAWN team entry be refused (31b open item)? This is still undecided and not in 38b scope.

**Status:** DONE_WITH_CONCERNS
**Summary:** Race fix correct and deadlock-free, proven by mutants. Req 6 pin matches the recorded policy (tags from the 31b I7 decision; 403s from PERMISSION_MATRIX tournaments READ_ONLY). Lint, typecheck, API e2e (83) and admin browser (12) are green.
**Concerns/Blockers:** M1: `assertRankingListFits` should also run inside the tx after the KEY SHARE lock (2 lines).
