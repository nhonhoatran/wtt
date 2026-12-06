# Phase 02e — developer report (2026-12-06)

Worktree F:/wtt-wt/v2-02e, branch v2/02e, 6 commits on main 23d631c. Env p37b (`kamito_tt_w1p37b_test`, 35 migrations).

## Commits
4c16aa1 schema + migration `20261206100100_add_team_side_lot_and_roster_max` (add-only: `Match.teamAbcSide`, `SubEvent.teamSideByLot` default false, `SubEvent.teamRosterMax`, two CHECKs; rollback rehearsed on `_test`) · 94bbeb5 shared helpers/contract/tests (`AbcSide`, `TEAM_ROSTER_MAX_LIMIT`, `effectiveRosterMax`, `sideSlots`, `setTieSidesBody`; `rubberSlots`/`rubberPlayerIds`/`slotsUsedBy` take trailing `abcSide = 1`) · 4abb4d3 API (sub-event DTO fields + team-rules guard, `sub-event-roster-max-guard.ts`, `teamSideByLot` in `SUB_EVENT_RULE_FIELDS`, roster max in team-roster.service, `PUT /admin/matches/:id/tie-sides` in tie-sides.service with route tag + audit, line-up `TIE_SIDES_REQUIRED`, rubber/tie view/public tie detail/match sheets follow the A-B-C side, sheets `abcPending`) · 2ad66f5 ui-consistency-checklist-p02e.md · fbfd54b admin UI (tie-side-lot-picker, editor, labels, use-tie-actions `setSides`, roster modal, sub-event modal, sheet note, print page) · eb36e3d admin browser spec `tie-side-lot.browser.mjs` (5 tests, not run).

## Tests (env p37b)
Shared 365. New e2e `team-tie-side-lot-and-roster-max` 7/7 (switch off = today; lot 2 swaps letters/rubber players/public letters; winnerSide/score relative to match sides; TIE_SIDES_REQUIRED/LOCKED, TIE_DECIDED, NOT_A_TEAM_ENTRY; umpire 403; audit; sheets; SUB_EVENT_HAS_DRAFT_DRAW; roster max 5, null keeps 4, range 422, lower-than-roster 409, non-TEAM refused). Unit tie-view +4, public-tie-detail 4/4. API regression 15 files 93/94 (one team-tie-standings 5 s timeout under load, 4/4 alone). Typecheck 14/14, lint 9/9, build 9/9. Admin unit 280. Client unit 433.

Pending (lead): `tie-side-lot.browser.mjs`, regression `tie-score-entry*`, `team-roster`, `team-entries` browser specs.

## Deviations
1. Roster range 2–8 per the phase's "Lead decisions" (`TEAM_ROSTER_MAX_LIMIT = 8`, CHECK BETWEEN 2 AND 8); BTC sets 5.
2. One line in `tie-drawer-body.tsx` (listed must-not-touch): passes `onSetSides` with the drawer's `expectedVersion`; without it the picker cannot write.
3. Extra `TieView.sidesPending` (sideByLot on, no lot recorded).
4. Reopen clears `teamAbcSide` for ties whose result resets (`clearReopenedTieRows`), since opponents change. Not in spec.
5. `public-tie-detail.test.ts` select expectation now `['teamAbcSide', 'teamRubbers']`.
6. Override wording "tối đa của nội dung này" only when set.
7. Team-only fields inline in sub-event-edit-modal after the format fields.
8. Client untouched (`tie-rubbers-table` reads slots from the API). Docs untouched. Audit labels untouched (02a pre-created `match.tieSides.set`).

## Open
Confirm deviation 2. V4c point scoring must use `rubberSlots(…, abcSide)`.
