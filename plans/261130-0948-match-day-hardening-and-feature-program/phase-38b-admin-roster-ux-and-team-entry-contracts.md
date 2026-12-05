# Phase 38b — Admin roster UX and team-entry contracts (Group AE)

**Status: implemented, awaiting merge** · **Schema migration: none** · **Effort ~1.5 d** · **Depends on:** main 58ef9f3. File-disjoint from 38a, 38c, 38d.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-38b-admin-roster-ux-and-team-entry-contracts.md`
Worktree `F:/wtt-wt/p38b`, branch `w8/p38b` from main.

## Context links
- Parent: [phase-38](phase-38-team-and-officials-follow-ups.md) req 3, 6, 7 (admin print), 9, plus the admin roster UX list in "Scope and files".
- Reviews: [p31b](reports/code-reviewer-261203-p31b-team-entries.md) I4, I6, I7 + W8 list · [p33a](reports/code-reviewer-261203-p33a-admin-team-ui.md) W8 list · [ui-verify p33a](reports/ui-verify-261203-p33a-roster-additions.md) :32, :38, :42, :43 · [p33b](reports/code-reviewer-261203-p33b-admin-tie-drawer.md) :180, :188.
- UI rules: [W7 checklist](ui-consistency-checklist-w7.md) (D), table "D" copy at :223.
- Later overlap (no conflict now): VTTF [02e](../261204-1108-vttf-boss-feedback-priorities/phase-02e-team-side-lot-and-roster-max.md) edits `sub-events.service.ts`, `sub-event-labels.ts`, `team-roster-modal.tsx`, `tie-sheet-rubbers.tsx`, `match-sheets-print-page.tsx` after 38 lands; it rebases on this phase.

## Already on main (verify, do not redo)
- I4 guard: `DisciplinesService.prepare` refuses a kind change with 409 `DISCIPLINE_IN_USE` (`disciplines.service.ts:45-52`; test `team-entry-capacity-merge-and-kind-guards.e2e-spec.ts:84`).
- I6 scoping: `draw-replace-entry.ts:40` passes `matchIds`; only a same-draw test exists (`team-tie-rows-cleanup.e2e-spec.ts:83`).
- I7 tags: rename `team.update`; member add/remove and captain `entry.update` (`route-tag-coverage.ts:35,52,85,149`). All five team routes need `tournaments.update` (`admin-teams.controller.ts`).
- Read-only roster dialog, rename, "Thêm đội" label, empty-roster line (33a fix rounds).

## Requirements (→ phase-38 numbers)
1. **(req 3) Kind change vs concurrent sub-event insert.** Today the check counts sub-events under the catalog's `NO KEY UPDATE` lock, which does not block the FK `KEY SHARE` of a concurrent `SubEvent` insert. `assertTeamRules` also reads the kind outside the create transaction. Fix:
   - `prepare` takes `SELECT … FOR UPDATE` on the discipline row before counting, and only when the kind changes;
   - sub-event `create`/`bulkCreate` lock their disciplines `FOR KEY SHARE` inside the committed transaction and re-run `assertTeamRules(tx, …)` there.
   - The helper goes in the new `discipline-kind-lock.ts`. The lock order (discipline before sub-event) is documented in its header.
2. **(req 3) Replace-entry across draws.** Add a fixture where one team has ties in two draws. The fixture seeds the second draw's tie rows directly, because today the API keeps all of a team's ties in one draw (p31b I6). Replacing the team in one draw clears only that draw's unstarted line-ups. A started rubber in the other draw does not refuse the replacement.
3. **(req 6) Pin the policies.** Route tags of the five team routes as listed above; RESULTS_OPERATOR, CHIEF_REFEREE and UMPIRE get 403 on add/remove/captain/rename; ADMIN passes.
4. **(req 7 admin) Best-of-7 tie sheet.** A printed tie sheet with best of 7 (9 game columns) fits its half page: no horizontal or vertical overflow. If the test exposes an overflow, fix it in `match-sheets-print.module.css` (dense class) without changing the best-of-5 layout.
5. **Roster dialog UX** (33a W8 list):
   - a. Esc in the rename inputs cancels the rename only: `onKeyDown` on the rename `Flex` → `stopPropagation()` + cancel. The dialog stays open.
   - b. "Bỏ đội trưởng" link on the captain's row (beside the `Tag`) → `PUT team-captain {playerId: null}`. Success "Đã bỏ đội trưởng". Hidden in read-only.
   - c. The full line reads "Đã đủ {max} VĐV." (full stop, as at `registration-questions-field.tsx:101`).
   - d. When an add fills the team, focus moves to the full line (`tabIndex={-1}`, `role="status"`) instead of being lost on `body`.
6. **Entries copy:**
   - a. The sub-event list count column (`sub-event-columns.tsx:83`) reads "Số VĐV/cặp/đội" only when the event has a TEAM sub-event; otherwise it stays "Số VĐV/cặp".
   - b. The toolbar add label comes from `ADD_ENTRY_LABELS: Record<CompetitorKind,string> = { SINGLES: 'Thêm VĐV', DOUBLES: 'Thêm cặp', TEAM: 'Thêm đội' }` in `sub-event-labels.ts`, so doubles now matches its panel title "Thêm cặp vào {code}". The checklist may change the copy.

## Decisions taken
- **Tie-v1 rules (req 9). Decision: keep current behaviour; owner may change later.** No blank-score rubber start, no rubber un-start, no wrong-player correction after a rubber starts, and official rubbers past a reopened decision point stay counted. Re-confirming an official rubber asks no reason. Pinned by `team-tie-scoring-policy.e2e-spec.ts` (regression only, not edited).
- The race fix uses row locks, not a schema change, and keeps the 409 code and copy.
- Read-only roles keep the read-only dialog from W7, with no new member view.

## Switch
None:
- items 1–3 are concurrency fixes and test pins with no visible change;
- 4 is a test (plus a layout fix only if it fails);
- 5a, 5c, 5d and 6 fix copy and keyboard handling of the approved W7 admin UI, all listed as W8 items in the p33a review;
- 5b only exposes the existing API path `PUT {playerId:null}`.

The admin has no runtime reader for AppSettings (only `identity`), so a switch would need new plumbing; see Unresolved.

## UI pages (for the ui-consistency checklist)
- Admin event hub, tab "Nội dung": the count column title.
- Tab "Danh sách đăng ký": the toolbar add label and add panel.
- The "Thành viên · {team}" roster dialog: Esc, captain clear, full line, focus.
- Print page `/events/:id/print/match-sheets`: only if the best-of-7 test needs a CSS fix.

## Related code files
- **Modify:**
  - API: `apps/api/src/modules/disciplines/disciplines.service.ts`, `apps/api/src/modules/sub-events/sub-events.service.ts`.
  - Admin: `apps/admin/src/pages/event-hub/{team-rename-form.tsx,team-roster-modal.tsx,team-roster-rows.tsx,use-team-roster.ts,entries-tab.tsx,sub-event-columns.tsx,sub-event-labels.ts}`; `match-sheets-print.module.css` only if step 4 fails.
  - Tests: `apps/admin/test/browser/{team-roster.browser.mjs,tie-score-entry-support.mjs}` (a `bestOf` option on the sheet fixture).
- **Create:** `apps/api/src/modules/disciplines/discipline-kind-lock.ts` · `apps/api/test/team-entry-contracts-w8.e2e-spec.ts` · `apps/api/test/support/team-cross-draw-fixture.ts` · `apps/admin/test/browser/tie-sheet-best-of-seven.browser.mjs`.
- **Must not touch:**
  - `team-entry.service.ts`, `team-roster.service.ts`, `team-tie-rows-cleanup.ts`, `draw-replace-entry.ts` (their behaviour is already correct; this phase only tests them);
  - `test/support/team-fixtures.ts` (shared, read-only), `tie-score-entry.browser.mjs`;
  - `entries-toolbar.tsx`, `entry-labels.ts`, `entry-columns.tsx`, `add-*-form.tsx` (VTTF 02a);
  - `apps/client/**`, `public-*` (38a/38d), exports and dashboard (38c).

## Implementation steps
1. `ui-consistency:finding-patterns` on the pages above → `ui-consistency-checklist-p38b.md`.
2. Write the F tests; confirm they fail on main (the race test fails reliably; see Tests).
3. API: `discipline-kind-lock.ts` (`lockDisciplineForKindChange(tx, id)`, `lockDisciplinesKeyShare(tx, ids)` with sorted ids), then wire it into `prepare` and into sub-event create/bulkCreate.
4. Fixture + cross-draw test; tag/RBAC pins.
5. Admin: 5a–5d, then 6a, 6b; best-of-7 browser test, with the CSS fix only if it is red.
6. Checks → `ui-consistency:verifying` (desktop + 390 px) → tester + code-reviewer.

## Tests
- **F** `team-entry-contracts-w8.e2e-spec.ts`:
  - (a) Race: open a transaction that has inserted a sub-event for discipline D but not committed. A concurrent PATCH of D's kind waits, then gets 409 `DISCIPLINE_IN_USE`. Reverse: a kind change holds `FOR UPDATE`, and a concurrent sub-event create then sees the new kind (TEAM rules → 422 `TEAM_FORMAT_REQUIRED`). Coordinate both with two `pg` clients; no sleeps as proof.
  - (b) Cross-draw replace: only this draw's line-ups are cleared, and the other draw's started tie does not refuse.
  - (c) The tag rules of the five routes.
  - (d) The RBAC matrix across ADMIN, RESULTS_OPERATOR, CHIEF_REFEREE and UMPIRE.
- **F** `team-roster.browser.mjs`:
  - Esc while renaming keeps the dialog open and drops only the draft;
  - "Bỏ đội trưởng" sends `{playerId:null}` and the Tag disappears;
  - the full line has its full stop and takes focus after the last add;
  - the read-only dialog shows no clear link.
- **F** `tie-sheet-best-of-seven.browser.mjs`: best-of-7 sheet with headers "Ván 1"…"Ván 7"; `scrollWidth <= clientWidth` and `scrollHeight <= clientHeight` on the tie section; the best-of-5 sheet is unchanged.
- **F** an entries-tab browser case (in `team-roster.browser.mjs`): doubles toolbar "Thêm cặp"; count title with and without a TEAM sub-event.
- Regression: `team-entries`, `team-entry-capacity-merge-and-kind-guards`, `team-tie-rows-cleanup`, `team-sub-event-guards`, `team-tie-scoring-policy`, `sub-events*`, `disciplines`/catalog specs, `cache-tags-coverage`, `permission-coverage`; admin browser `team-entries`, `tie-score-entry*`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm turbo run lint typecheck --filter @kamito/api --filter @kamito/admin
pnpm --filter @kamito/api exec vitest run test/team-entry-contracts-w8.e2e-spec.ts test/team-entry-capacity-merge-and-kind-guards.e2e-spec.ts test/team-tie-rows-cleanup.e2e-spec.ts test/team-sub-event-guards.e2e-spec.ts test/team-tie-scoring-policy.e2e-spec.ts test/cache-tags-coverage.e2e-spec.ts test/permission-coverage.e2e-spec.ts
node --test --test-concurrency=1 apps/admin/test/browser/team-roster.browser.mjs apps/admin/test/browser/tie-sheet-best-of-seven.browser.mjs apps/admin/test/browser/tie-score-entry.browser.mjs apps/admin/test/browser/team-entries.browser.mjs
```

## Success criteria
- Kind change and sub-event insert serialise in both orders; no TEAM discipline ends up with a non-team sub-event (test a).
- Cross-draw replacement is scoped (test b). Tag and RBAC policies are pinned.
- The best-of-7 sheet fits its half page; best-of-5 is unchanged.
- The roster dialog keyboard and focus behaviour pass in the browser; copy matches the p38b checklist.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| `FOR UPDATE` on a discipline blocks sub-event inserts briefly | L×L | taken only when the kind changes, which is rare |
| Deadlock between discipline and sub-event locks | L×M | one lock order (discipline → sub-event), sorted ids for bulk |
| Race test flaky under load | M×M | two explicit `pg` clients and the lock wait observed via `pg_locks`, no timers |
| A best-of-7 CSS fix shifts best-of-5 | L×M | the best-of-5 assertions stay in the same run |

## Rollback
Revert the branch commit; no data or schema change.

## Unresolved questions
- Do admin UX fixes (5b "Bỏ đội trưởng", 6b "Thêm cặp") need a switch? It would need an admin settings reader. The default here is no switch.

## Result (2026-12-05)
- **Implemented, not merged.** Branch `w8/p38b` (worktree `F:/wtt-wt/p38b`), in `w8/p38-int`. Not pushed.
- **Checks:** lint/typecheck pass. Race tests red on main, green with fix (both orders). API e2e set green. Admin node 276 pass. Admin browser: team-roster 9, best-of-7 2, count title 2. Best-of-7 fits with no CSS change.
- **Review:** code-reviewer 8.5/10, no Critical/High. Fixed: M1 (`assertRankingListFits` re-run inside the tx, with race test), L1, L4, L5, L6. Open: L2 (discipline deleted between resolve and tx gives an unmapped FK error), L3 (RBAC test does not assert captain unchanged), L7 (best-of-7 test uses short labels only, a coverage gap), L8 (hint "Bấm số VĐV/cặp" wording).
- **UI check:** no differences left. Focus on a refused captain write fixed; "Hủy" stays disabled while saving by decision.
- **Deviations:** one-line edit to `sub-events-tab.tsx` (outside the list); extra helper `support/held-transaction.ts`; focus restored to the rename link (beyond spec).
- **Open (owner):** switch for 5b/6b (default none); roster writes on a WITHDRAWN team entry (31b open item).
