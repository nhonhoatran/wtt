# P37a team scoring and tie lifecycle (w8/p37a)

## Decisions (evidence)
- compareRatio: 0/0 == 3/0 and 0/0 > 5/1 (den 0 always larger). Red tests: 6 of 10 failed before the change (RUBBER/GAME/POINT ratio and the three H2H variants).
- Fix at the criterion, `tiebreak-resolvers.ts`: 0/0 counts as 0/1. Result: n/0 > finite > {0/0, 0/n}; two n/0 level. compareRatio untouched.
- Best-placed: not changed. Golden pins (3) pass before and after. Open: 0/0 with played > 0 still beats finite there.
- Walkover modes: seeded team rule = AWARD_REMAINING_TO_WINNER, rubber criteria, not default. Gap: team sub-event with no explicit rule gets the default individual rule (no rubber ratio, same scoring mode). Recorded in a test, not changed (needs product decision).
- Pinned as v1 (API spec): reopened tie games1/games2 null, official rubbers kept, tie leaves table; re-confirm unchanged rubber needs no reason; 3-2 flipped to 4-1 keeps and counts rubbers 4-5; withdrawal walkover stores null totals, standings derive 3-0 (team 7/1, 4/4, leaver 0/6).
- Un-start / started-slot correction: untouched. Results-strip freshness: not done (no tag policy).

## Counts
- Engine 379/379 (36 files; +13 new). API typecheck + lint clean. API specs 14 files, 56/56 (team ties/standings/rows/presets, reopen x3, group standings x2, best-placed x4, new policy spec 5/5). No shared contract change, so no admin/client typecheck. Invisible-char scan clean; files < 200 lines. No migration.

## Files
- packages/competition-engine/src/tiebreak-resolvers.ts; tests tiebreak-zero-denominator.test.ts, best-placed-zero-denominator.test.ts
- apps/api/test/team-tie-scoring-policy.e2e-spec.ts
- docs/draws-and-groups.md, docs/match-results.md; phase-37a file notes

## Unresolved
1. Default rule for team group sub-events: select the team rule automatically?
2. Best-placed 0/0 with played > 0 for individual COUNT_PLAYED_ONLY.
3. Re-confirm reason, un-start, started-slot correction, stored 0/0 for withdrawal walkovers: still v1.
