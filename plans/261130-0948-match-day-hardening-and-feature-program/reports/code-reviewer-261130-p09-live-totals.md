# Code review: P09 Live game totals on public pages

Worktree `F:\wtt-wt\p09` (branch w1/p09-live-game-totals, base main 2693371), uncommitted. Reviewer: code-reviewer, 2026-11-30.

## Scope
- API: `public-live-games.ts` (+test), `public-match.serializer.ts`, `public-bracket.query.ts`, `public-bracket.serializer.ts`, `test/public-live-game-totals.e2e-spec.ts`
- Shared: doc comments in `public-competition-contract.ts`, `public-bracket-contract.ts`
- Client: `lib/match-display.ts` (+test), `match-scoreboard.tsx`, `match-table.tsx`, `match-sidebar.tsx`, `results-strip-item.tsx`
- About 53 lines changed plus 3 new files. File ownership matches the spec. Nothing outside the list was touched.

## Verification run
- DB target: `kamito_tt_w1p09_test` (the `_test` guard passed).
- `@kamito/shared` build, API typecheck and API lint: all clean. `git diff --check`: clean.
- API set, 10 files: src/modules/public-competition, public-live-game-totals, public-bracket, public-matches, public-schedule, public-results-strip, public-groups-entries, public-players, public-match-dst. Result: **10/10 files, 73/73 tests passed.**
- Client typecheck and lint: clean. Client unit suite: **51/51 files, 299/299 tests** with test.env sourced. Without it, 2 Redis integration files fail on a missing REDIS_URL. That is an environment issue, not a code failure.
- Query probe: I seeded 40 matches in a transaction that was rolled back, then ran the card select with Prisma query logging (scratchpad `p09/probe2.mjs`).

## Correctness (all verified)
- **Only finished games count.** A game counts only when `checkGame` returns null. Games after a side reaches `gamesToWin` are skipped. An in-progress game (10-10, 7-5, 2-1) is not counted. This is the same rule as `validateProgressGames`, so the public count matches what the admin accepted.
- **Non-LIVE matches use stored values.** OFFICIAL, including RETIRED, WALKOVER and DISQUALIFIED, returns the stored values. A group-withdrawal walkover stays null, which matches Validation Session 1. SCHEDULED stays null. A LIVE match always has `resultType` null (reopen clears it), so result types never reach the derivation.
- **Format resolution is identical to the admin's.** The card uses `pickMatchFormat(m.round, m.draw, m.subEvent)`, the same call as `resolveMatchFormat` (`match-result-view.ts:34`). The bracket calls it per round with the round, the selected draw and the sub-event, so round overrides are honoured. Group matches use their group round's format.
- **Every public emitter is covered.** Every public emitter of `games1`/`games2` is either `toPublicMatchCard` or the bracket `toMatch`. Matches list, detail, schedule, groups, strip and player results all inherit the change. Player results are OFFICIAL-only, so they are unaffected.
- **No client code reads a non-null total as "finished".** `bracket-derivations`, `match-summary` and `player-match-perspective` all check `status`/`winnerSide` first.
- **No new public fields.** `matchFormat` is selected but never serialized, because both serializers are whitelists. The existing exact field snapshots still pass: public-matches:73/80, public-schedule:95, public-results-strip:54, public-groups-entries:51, and public-bracket EXPECTED_FIELDS.
- **Client rendering.** A real 0 for a started match still renders (`gamesTotalText(0,0)` gives "0 – 0", and the e2e checks 0/0 on every view). A null total renders as one "–".

## Query cost (measured)
- **Card queries.** Prisma 7 here has no `relationJoins`, so it runs one query per relation, batched with IN. Each card `findMany` goes from **11 to 14 SQL statements**: one `MatchFormat WHERE id IN (...)` for each of round, draw and subEvent. The Round, Draw and SubEvent queries also gain a `matchFormatId` column. Returned rows equal the number of distinct formats, usually 1 to 3.
- **Schedule.** Schedule is a single nested `eventSession.findMany`, so it gets **+3 statements for the whole event**, not per session or per match. Matches list, strip (×2 queries), groups and player results are each +3 per `findMany`.
- **Bracket.** +3 in total: +2 on the sub-event query (sub-event format, draws' format) and +1 on rounds (round format).
- **Verdict.** Not heavy. The added cost is round trips, not rows, so it only matters under pool pressure. That belongs in the W3 k6 (F3) check the spec already plans. No index is needed: every lookup is a primary-key IN.

## Cache tags
- **No new tags are needed.** Totals are derived at read time. `match.saveProgress` and `match.start` already emit the event, schedule, draw, groups, match and player tags.
- **Pre-existing gap (Medium).** See finding M1: the results strip is not refreshed by those tags.

## Findings

### Critical
None.

### Important
None blocking.

### Medium
- **M1 (pre-existing, outside P09 file ownership): the results strip is never invalidated on start or save-progress.**
  - **Where:** `apps/api/src/modules/revalidation/cache-tags.ts:119-121`. `match.start`, `match.unStart` and `match.saveProgress` use `matchWithPlayerTags`, which does not include `t.resultsStrip()`. Only `matchResultTags` includes it.
  - **Scenario:** a game is saved as 11-9. Match detail, schedule, bracket and the matches list refresh at once. The header strip keeps the old total (and the old game scores, a problem that already existed) until `MATCHDAY_REVALIDATE_SECONDS` expires. A newly started match also takes up to one TTL to appear in the strip.
  - **Spec impact:** the spec's success criterion "refreshed by the existing tags" is only true up to the TTL for the strip.
  - **Fix (lead / W8):** add `t.resultsStrip()` for start, unStart and saveProgress, e.g. `'match.saveProgress': matchResultTags`. Trade-off: the strip tag is global, so it would be invalidated on every save in every event. That is acceptable for a short-TTL header.

### Minor
- **m1: the new field-path check is tautological.**
  - **Where:** `apps/api/test/public-live-game-totals.e2e-spec.ts:111`. The test filters the paths down to `MATCH_CARD_KEYS` and then compares them with `MATCH_CARD_KEYS`, so a leaked `matchFormat.*` path would pass.
  - **Coverage today:** the leak guard currently comes from the existing exact snapshots, which are fine.
  - **Fix:** compare exactly, as public-matches.e2e-spec.ts:73 does: `expect(sortedPaths(detail)).toEqual([...MATCH_CARD_KEYS, ...MATCH_DETAIL_KEYS].sort())`. Running it on a LIVE match also guards the LIVE branch.
- **m2: format overrides are not tested.**
  - **Where:** `public-live-games.test.ts:29-34`. The `publicMatchFormat` test covers round and sub-event, but not the draw-level step. No test exercises the bracket's per-round format with an override.
  - **Good discriminator:** a 15-13 game is "finished" under an 11-point format (`hi > target`, margin 2) but in play under a 21-point format.
  - **Fix:** add a draw-override case, plus a `toPublicBracket` unit case with a 21-point round override over an 11-point sub-event, where LIVE `[15-13]` must give 0/0.
- **m3: the en dash literal is still repeated.**
  - **Where:** `match-scoreboard.tsx:25` (`'–'` in the SCHEDULED branch) and `match-sidebar.tsx:76`. The rendered output is the same, so this is cosmetic.
  - **Fix:** use `NO_VALUE` in both places.
- **m4: the null total in the match table is read aloud.**
  - **Where:** `match-table.tsx:76`. When a match has started but its total is null (withdrawal walkover), a bare "–" renders that assistive technology announces. The SCHEDULED branch wraps its dash in `aria-hidden`.
  - **Severity:** this follows the spec, and the walkover sentence elsewhere conveys the result, so it is optional.
- **m5: one spec case was adapted to the fixture.** The spec's e2e case `[11-9, 11-7, 3-2] → 2/0` assumes best of 5. The fixture is best of 3, so the e2e uses two finished games instead. The unit test "counts nothing after a side reached gamesToWin" covers the original rule. Acceptable.

## Positive notes
- **Small and focused.** The helper is 31 lines, reuses the engine (`checkGame`, `gamesToWin`) and the shared `pickMatchFormat`, and adds no duplicated rules.
- **Clean contract.** Stored semantics are untouched. The serializers stay whitelists. The doc comments state the LIVE meaning in the shared contract.
- **The e2e is real.** It uses Postgres and the actual admin start, save-progress and confirm routes, and checks all five public views, including the strip and the bracket.

## Score: 9/10. Safe to commit: yes
M1 is pre-existing and outside the file ownership; flag it to the lead. m1 and m2 are cheap follow-ups that can land with this phase if desired.

## Unresolved questions
1. Should the strip tag be added to start/saveProgress (M1) in this program (W8) or left to TTL?
2. Spec Q1 (withdrawal walkovers storing 0/0) remains open for W8, as recorded.
