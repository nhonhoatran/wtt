# Phase 37a — Team scoring and tie lifecycle edge cases (Group AD)

**Status: completed (w8/p37a)** · **Schema migration: none.**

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

## Implementation notes

- Decision (criterion level): in tiebreak-resolvers.ts a 0/0 ratio counts as 0 (never a sweep or above a finite ratio). Before: 0/0 = 3/0 and 0/0 beat 5/1. compareRatio is unchanged; two n/0 stay level.
- Best-placed ranking unchanged; golden pins in best-placed-zero-denominator.test.ts pass before and after. Open: 0/0 with played > 0 still beats finite ratios there (individual COUNT_PLAYED_ONLY walkovers; no best-placed for teams in v1).
- Evidence: seeded team rule is AWARD_REMAINING_TO_WINNER with rubber criteria, but not default; a team group sub-event without an explicit rule resolves the default individual rule (no rubber ratio). Recorded as a known gap, not changed.
- Reopen null score, stored official rubbers past a new decision point (3-2 to 4-1), withdrawal-walkover stored null totals vs derived standings, re-confirm without reason: all pinned as v1 in team-tie-scoring-policy.e2e-spec.ts. No un-start/started-slot change.
- Not done: results-strip freshness on start/save-progress (no data/tag policy selected).

## Fix round (lead follow-up, review I1-I4, M1-M4)

- **Decision:** 0/0 = 0 for individual and team events, and for best-placed game/point ratios - lead-chosen 2026-12-04 under the owner's --auto instruction, owner may veto. Implemented as `compareContestedRatio` (ratio-compare.ts); `compareRatio` unchanged. This reverses the earlier "best-placed unchanged" note.
- Golden fixtures (individual A/B/C cycle, both scoring modes; team COUNT_PLAYED_ONLY tie-walkover cycle): COUNT_PLAYED_ONLY changes the order and qualification (A out, C in); AWARD_REMAINING_TO_WINNER is unchanged. Red against the old resolver.
- Drift dry run: scripts/check-group-standings-drift.mjs (read-only, target-guarded), runbook in docs/deployment-guide.md. Run on the p37a _test DB: 0 groups (specs clean up), exit 0.
- Known gap now also records the unfinished-loss difference (default rule 1, team rule 0) and goes through POST /sub-events.
- Spec lifecycle tests use a fresh group each.
