# Phase 38d report (fullstack-developer)

Branch w8/p38d (from main ce62637), worktree F:/wtt-wt/p38d. Not pushed.

## Commits
- d4846fc feat(teams): accent-insensitive team order and search and a roster line on the entries tab, both behind switches
- review-fix commit (see "Review fixes" below)

## Files changed
- Shared: tournament-settings.ts (`teams.accentInsensitiveNames`), public-site-display-settings.ts (`public.entries.showTeamRoster`), public-competition-contract.ts (`PublicEntryItem`). Registry/index untouched (spreads pick the settings up).
- API: new teams/team-name-search.ts; public-entry-page.query.ts (5th param teamOrder); public-entries.query.ts (switches + batched roster); public-matches.query.ts; entries-query.service.ts; match-query.service.ts.
- Client: players/entry-table.tsx, entries page.tsx (rosterLabel), tests/e2e/team-events.spec.ts (+1 test).
- Tests: api/test/team-name-accent-order-and-search.e2e-spec.ts, client/tests/unit/entry-table-team-roster.test.ts.
- Plan: ui-consistency-checklist-p38d.md.
- No migration (folder count 33), no i18n edits.

## Test counts (p36a env, _test DB)
- lint + typecheck shared/api/client/admin: pass.
- New e2e spec: 7 tests pass after review fixes (5 before). Regression API e2e (11 files) 94 tests pass; with public-card-query-cost + cache-tags-coverage re-run after fixes: 16 pass.
- Unit: shared 343, client 392 (+3 new), api src 387.
- Playwright team-events.spec, workers=1, production build: 14 pass (incl. new roster test, desktop+mobile).
- No leftover AppSetting rows for the keys (checked).

## Deviations
- Fixture nameEn "Hà Nội City <tag>" instead of "Ha Noi City" (the unaccented one matches raw search with the switch off).
- Fixtures Đà Nẵng / đội hà nội 2 rather than Đông Anh / Ánh; Đ/đ parity is pinned by public-player-names spec.
- code-reviewer / ui-consistency:verifying skills not run by me (no Skill tool).

## Known failure on main (not 38d)
team-events.spec "a confirmed rubber revalidates the open tie and team pages" fails desktop+mobile in this env: tie row stays "Đang đấu" after clock.fastForward(40s). Ran: with my changes (production build, ports 3160-3163), dev mode, and with all my changes stashed + packages/api/client rebuilt from ce62637 (production build): fails identically. Other 14 pass.

## Review fixes
- M1: numeric guard regex was `/^d+$/` (letter d) -> `/^[0-9]+$/`; search term computed once in `list()` via `searchTerm()` and passed to `searchWhere`/`teamsNamed`. Tests: match number, `#N`, bare "d", "dd" with the switch on.
- M2: public entries read page size + both switches with one `getMany`; public matches read page size + accent switch with one `getMany` (no extra round trip vs main).
- L3: test across a page boundary (page size 6, 8 teams, accent order page 1 vs 2) and a team with no members (`roster: []`).
- Checklist T1 corrected: `.club` from players.module.css had no earlier use on the entries tab.

## Unresolved questions
none
