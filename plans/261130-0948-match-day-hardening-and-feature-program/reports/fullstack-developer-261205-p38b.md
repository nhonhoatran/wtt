# P38b implementation report (branch w8/p38b, worktree F:/wtt-wt/p38b)

Commits: bb47bb4 fix(api) kind-change locks + contract tests; dd65b5d feat(admin) roster dialog + entries copy + browser specs + checklist. Not pushed.

## Files
API (src): disciplines/discipline-kind-lock.ts (new, 25 lines), disciplines/disciplines.service.ts, sub-events/sub-events.service.ts.
API (test): team-entry-contracts-w8.e2e-spec.ts, support/team-cross-draw-fixture.ts, support/held-transaction.ts (new, extra helper).
Admin src: event-hub/{team-rename-form,team-roster-modal,team-roster-rows,use-team-roster,entries-tab,sub-event-columns,sub-event-labels,sub-events-tab}.
Admin tests: browser/{team-roster,tie-score-entry-support (bestOf option)}.mjs, new browser/{tie-sheet-best-of-seven,sub-event-count-title}.browser.mjs.
Plan: ui-consistency-checklist-p38b.md.

## Done
- Req 3 race: prepare takes FOR UPDATE on discipline only when kind changes, then counts; create/bulkCreate take FOR KEY SHARE (sorted ids) and re-run assertTeamRules(tx) in the committed tx. Lock order documented in header.
- Race test: holder tx on its own pooled connection (pid via pg_backend_pid), waiter = real HTTP request, wait observed with pg_blocking_pids polling (15 s deadline, 60 s test timeout). Both orders. Verified red on main (both race tests fail "no backend became blocked"), green with fix.
- Cross-draw replace, tag pin (5 routes), RBAC matrix (RESULTS_OPERATOR, CHIEF_REFEREE, UMPIRE 403 x5 routes; ADMIN passes).
- Best-of-7 print test (screen + print media): passes with NO CSS change; best-of-5 still 5 game columns and no overflow.
- UI: 5a Esc (stopPropagation + cancel, focus returns to the link so next Esc closes dialog), 5b "Bỏ đội trưởng" PUT {playerId:null}, 5c full stop, 5d focus on full line (not when dialog opens full), 6a count title, 6b ADD_ENTRY_LABELS.

## Tests
- typecheck + lint api/admin: pass.
- API e2e (13 files, 91 tests: the 7 phase specs + sub-events, sub-event-fee-settings, catalogs, catalog-revalidation, discipline-colors, team-entries): pass. API src unit: 66 files/387 tests pass.
- Admin node tests: 276 pass. Admin browser: team-roster (8), tie-sheet-best-of-seven (2), sub-event-count-title (2), tie-score-entry + guards + state-guards, team-entries: 41 pass total.
- Env: per-process test.env (DB kamito_tt_w1p33b_test); no .env edited. admin-full-flow.lock absent; mocked browser specs do not take it.

## Deviations
1. finding-patterns skill: no Skill tool in this agent; checklist written by hand from W7 checklist + code. Checker should verify its "Reference" column. `ui-consistency:implementing` likewise not invocable.
2. Edited sub-events-tab.tsx (not in the phase list): one line passing `hasTeam` to subEventColumns, which cannot see the rows otherwise.
3. Extra test helper support/held-transaction.ts; count-title browser case is a separate file (sub-event-count-title.browser.mjs) because it needs the SubEventsTab route, not the EntriesTab fixture.
4. Prisma pooled connections used for the two sessions (pg is not an api dependency; no dependency added).
5. Focus restore to the rename link is an addition beyond the spec (needed so Esc still reaches the dialog afterwards).

## Unresolved
- The hint "Bấm số VĐV/cặp để xem danh sách đăng ký" under the content table keeps the old wording (left as is).
- No switch added (as decided).

**Status:** DONE_WITH_CONCERNS (concerns = deviations 1-2 only)

## Review fixes (code-reviewer-261205-p38b)
- M1: `assertRankingListFits(tx, ...)` re-run inside the committed tx in create and bulkCreate after the discipline lock (pre-tx check kept). New race test (SINGLES->DOUBLES pending, create with a singles list refused with fields.rankingListId, no sub-event created); red without the fix, green with it.
- L1: held-transaction `holder.catch(failed)` so a transaction that never opens fails fast.
- L4: Esc and "Hủy" ignored/disabled while the rename save is in flight.
- L5: after "Bỏ đội trưởng" focus goes to that row's "Đặt làm đội trưởng"; after "Đặt làm đội trưởng" focus goes to that row's "Bỏ đội trưởng" (browser spec asserts both).
- L5b/L6: Esc handler ignores events while `isComposing` (stopPropagation kept so the dialog stays open).
- Left as is: L2, L3, L7, L8.
- Re-run: api+admin lint/typecheck pass; e2e (w8, sub-events, sub-event-fee-settings, catalogs, catalog-revalidation, team-sub-event-guards) 44 pass; admin node 276 pass; team-roster browser 8 pass. No browser case for Esc during an in-flight save (mock answers instantly).

### Review fixes, round 2 (ui-verify-261205-p38-admin)
- `useTeamRoster.run()` now resolves true (saved) or false (refused); it still never rejects, so other callers are unaffected. The roster rows set pending focus to the counterpart button on click; on `false` they return it to the clicked button (re-render forced so the focus effect runs) and a vanished target with no write pending clears it. New browser case: refused PUT keeps focus on the same button, no stale focus afterwards (also on the set path).
- Esc in the rename input (dialog stays open, draft dropped, link focused, second Esc closes) was already covered by the existing "Esc while renaming..." spec; left as is.
- Checklist rules 4 and 5 corrected (3 "Đã đủ" lines incl. nav-items-setting-editor.tsx:62; real focus precedents).
- Re-run: admin lint/typecheck pass, admin unit 276 pass, team-roster browser 9 pass.
