# Phase 38a implementation report (2026-12-05)

Worktree F:/wtt-wt/p38a, branch w8/p38a. Commits: 24f6388 (ui checklist), 0277410 (feature + tests). Not pushed.

## Files changed
- API: public-live-games.ts (select narrowed to OFFICIAL + LIVE match), public-tie-detail.ts (RUBBERS_SELECT first, LINEUPS_SELECT only when started), visitor-errors.ts + registration-submit.service.ts (visitorError('TEAM_REGISTRATION_UNSUPPORTED'), unused import dropped).
- Shared: public-account-contract.ts (new code in PublicAccountErrorCode).
- Client: new components/players/player-names.tsx; tie-lineups.tsx (aria-labelledby, ids lineup-{matchNo}-{side}); tie-rubbers-table.tsx and team-roster-table.tsx use PlayerNames; session-table-schedule.tsx passes eventSlug; i18n vi/en copy.
- Tests new: public-tie-detail.test.ts (4), public-team-tie-select-and-withdrawn.e2e-spec.ts (4), team-lineups-and-schedule-links.test.ts (6). Touched: account-error-copy.test.ts, e2e team-events.spec.ts (+2 tests, new locator), support/team-events-world.ts (withdrawn team, schedule session for the final).
- Plan: ui-consistency-checklist-p38a.md (committed in worktree).

## Test results (env F:/wtt/test-results/261130-w1-p33a/test.env, DB kamito_tt_w1p33a_test)
- lint + typecheck shared/api/client: pass.
- API unit src: 391 pass. Shared: 343 pass. Client unit: 395 pass. test:print: 9 pass (after production build).
- API e2e: new spec 4/4; public-team-events, public-team-tie-guards, team-sub-event-guards, cache-tags-coverage, public-card-query-cost: 28/28 pass (incl. new).
- Playwright team-events.spec.ts, --workers=1, next start prod build, ports 3150/3151/3152 (process env only): 18/18 (desktop + mobile).

## Deviations
- `ui-consistency:finding-patterns` and `:implementing` skills are not available as a Skill tool in this subagent, so the checklist was written by hand from the W7 checklist and code reads; UI built to it. Checker should verify.
- Team-submit pin uses a separate team sub-event without a published draw (a locked draw answers REGISTRATION_CLOSED first).
- Did not confirm the new tests fail on main by running them there (the unit test's single-query assertion cannot hold on main by construction).
- Withdrawn-team e2e fixture puts the withdrawn team in the group sub-event; "3 đội" count assertions still pass.

## Unresolved questions
- None blocking. The schedule link ships without a switch as decided.

**Status:** DONE

## Review fixes
- M1: removed the `match: { status: 'LIVE' }` relation filter from PUBLIC_TIE_RUBBERS_SELECT (separate statement could straddle the OFFICIAL commit); field narrowing kept. Unit tests added in public-live-games.test.ts (select filters on rubber status only; LIVE tie scores 1-1 from returned rubbers). API public-competition unit: 22 pass.
- L5: client unit test for an empty/TBD schedule side (no link). Client unit: 396 pass.
- Lint/typecheck api+client pass. E2E public-card-query-cost, cache-tags-coverage, new p38a spec, public-team-events: 20 pass (query cost unchanged vs main since the select is back to its main shape).
- Commit: see `fix(public): keep tie rubber read free of a tie-status relation filter` on w8/p38a.

## UI check fixes
- Runner: failureState (exported) shows the code's own copy for a 422 with no/empty fields via new optional ownErrorCopy hook (wired in accountTransport; new ownAccountErrorMessage). 422 with fields and unknown codes unchanged. Side effect: ENTRY_INELIGIBLE copy now shows (intended).
- Copy: en "Team competitions do not take online registration. ...", vi "... Hãy liên hệ ban tổ chức."; stale tie-lineups comment fixed; checklist T1/T2/T3 updated.
- Tests: auth-action-failure-state.test.ts (3). Client unit 399 pass; client lint/typecheck pass. Playwright not re-run (team-events does not cover the registration error path).
- Commit: bd558a9.
- Re-check fix: own-copy hook limited to allowlist OWN_COPY_422_CODES = [TEAM_REGISTRATION_UNSUPPORTED] (account-error-copy.ts); ENTRY_INELIGIBLE (422, no fields) keeps the general error (test added). PlayerNames comment narrowed. Client unit 400 pass; lint/typecheck pass. Commit 9f115cf.
