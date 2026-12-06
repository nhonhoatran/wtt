# Phase 40c — developer report (2026-12-06)

Worktree F:/wtt-wt/p40c, branch w8/p40c from main 23d631c. No migration. Env p36c (`kamito_tt_w1p36c_test`, migrated to 34).

## Commits
- `7ff54e7` refactor(api): one public-profile predicate and shared player name select
- `9348553` refactor(api): resolve player entry ids first for results and win-loss record

## Done
1. `apps/api/src/modules/public-scope/public-player-privacy.ts` (+test): `PUBLIC_PROFILE_WHERE`, `publicProfileSql(alias)` (plain identifier only, throws otherwise), `hasPublicProfile`, `publicProfileSlug`, `PUBLIC_PLAYER_NAME_SELECT`, `PublicProfileFlags`.
2. Switched to it: public-players.query (re-exports `PUBLIC_PROFILE_WHERE`), public-player.serializer (02a unit behaviour untouched), public-player-profile.query, public-bracket.serializer, public-bracket.query (`PLAYER_SELECT` same keys), public-claim-view, public-player-results.query. Comment only: public-player-brief, player-lookup-visibility (stays a separate, wider rule). `toPlayerName`/`toPublicPlayer` signatures and output unchanged.
3. `test/public-profile-privacy-matrix.e2e-spec.ts` (4 tests; public/private/inactive/merged players across list, profile, results, upcoming, bracket, match cards, entries; legal name never appears). Team roster and claim view covered at function level on real rows, not via HTTP. Photo not asserted.
4. `public-player-results-where.ts`: added `publicPlayerEntryIds`, `publicPlayerResultsByEntriesWhere`, `publicPlayerOutcomeByEntriesWhere`; old helpers unchanged and still exported. New `public-player-record.query.ts`.
5. Results: entry-id lookup, then `$transaction([findMany, count])`. Profile record: entry ids, then two counts in one `$transaction`. No entries → empty page, 0-0.
6. `test/public-player-results-query-shape.e2e-spec.ts` (+ support `player-results-shape-fixture.ts`, `player-results-explain.ts`), 5 tests: old vs new shape identical ids/total/wins/losses per page (singles, pair A, pair B; draft draw, cancelled event, voided and scheduled matches excluded); 1 `entry.findMany` + 1 `$transaction` per results request.

## EXPLAIN (fixture size: Match 23, Entry 24)
Old shape seq-scans Pair/Competitor; new shape scans no identity tables. With `enable_seqscan=off` the side predicate uses a BitmapOr over `Match_side1EntryId_idx` / `Match_side2EntryId_idx`. One more statement per request (entry-id lookup) in exchange for index-friendly predicates and a consistent list+count snapshot.

## Validation
Lint + typecheck @kamito/api pass. Unit public-scope 7 cases pass. Phase set (7 files) 56/56. Regression (public-competition, public-team, account-matches, player-claims, public-site, public-account) 16 files 96/96. Full API suite not run. No client/admin changes, so no browser specs.

## Concerns
Full API suite owed at the gate; claim and team roster not through HTTP; EXPLAIN fixture-sized only. `public-player-upcoming.query.ts` left as is (phase default). Docs left to 40e.
