# Phase 37a — Team scoring and tie lifecycle edge cases (Group AD)

**Status: pending** · **Schema migration: undecided; default to no migration unless a required contract change proves otherwise.**

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-37a-team-scoring-and-tie-lifecycle.md`

## Scope and files

Resolve the W7 review's edge cases in shared tie scoring, competition engine/API, and admin re-confirm behavior. First demonstrate outcomes with tests and policy fixtures; do not change global ratio semantics on assumption.

- **Inspect/modify if justified:** `packages/competition-engine/src/ratio-compare.ts`, `best-placed-ranking.ts`, `group-standings-team.ts`, `packages/shared/src/team-tie-score.ts`, `apps/api/src/modules/teams/` and match-results tie services/views, `apps/admin/src/pages/results/tie-rubber-score-panel.tsx`.
- **Tests:** engine ratio and standings tests, team tie API e2e, reopened tie public/admin views, audit reasons, best-placed regressions.
- **Must not touch:** custom team formats/MLP (out of scope); change official results without tests and explicit domain rationale.

## Required investigation and decisions

1. Demonstrate `compareRatio(0/0, 3/0)` and denominator-zero ordering in each caller: overall/head-to-head rubber ratios, game/point ratios, and best-placed ranking. Compare `COUNT_PLAYED_ONLY` and `AWARD_REMAINING_TO_WINNER` for team walkovers. The seeded team rule already uses `AWARD_REMAINING_TO_WINNER`; verify this is actually selected for each team discipline.
2. Keep unrelated ratio consumers stable. If the correct policy differs by tiebreak criterion, encode the policy at that criterion rather than silently changing the shared comparator.
3. Add a regression for the null tie score after reopen and confirm the stored official rubbers remain counted after a new decision point, matching the recorded v1 choice.
4. Revisit P09's unresolved withdrawal-walkover totals: compare stored totals (`null`/`0–0`) against derived totals across official WALKOVER, RETIRED, DISQUALIFIED and withdrawn-group cases. Preserve current stored semantics until the domain says which values represent unplayed versus completed games; add matching API/public-view tests before altering storage.
5. Decide whether re-confirming an unchanged official rubber needs a reason. Until a product/domain decision exists, preserve the current API contract and make the behavior an explicit known gap; do not add an arbitrary reason requirement.
6. Rubber un-start or correction of a player in an already-started rubber is not implicit scope. Keep current v1 restrictions unless the API's review proves a safe state transition and compatibility requirement.

## Validation

- Full comparator consumers and best-placed suite; team standings fixtures for zero-rubber walkover, played-only, and remaining-to-winner policies.
- Public live-total regressions for stored versus derived withdrawal-walkover cases; include results-strip freshness on start/unStart/save-progress (P09 M1) only if the selected data/tag policy supports it without turning game saves into global cache churn.
- API tests around reopen, re-confirm, audit, advancement, and tie detail; admin/browser tests for the corresponding drawer state.
- Verify migration-free if possible. Any schema change needs a separate additive migration and rollback rehearsal on `_test`.

## Risks

Changing 0/0 globally can reorder best-placed results and existing group tie-breaks. Use golden fixtures for all call sites before selecting a policy.

## Exit criteria

Scoring policy and edge-case behavior are documented, tests prove the chosen semantics for every affected consumer, and no unrelated ranking order changes.
