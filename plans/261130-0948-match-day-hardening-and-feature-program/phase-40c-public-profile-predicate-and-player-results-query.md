# Phase 40c — One public-profile predicate and the player-results query shape (Group AG)

**Status: pending** · **Schema migration: none (indexes already exist)** · **Effort ~1.5 d** · **Depends on:** VTTF 02a merged to main (shared files, see overlap). File-disjoint from 40a, 40b, 40d, 40e.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-40c-public-profile-predicate-and-player-results-query.md`
Worktree `F:/wtt-wt/p40c`, branch `w8/p40c` from main **after 02a lands**.

## Context links
- Parent: [phase-40](phase-40-runtime-client-and-release-hygiene.md) req 7(c), 7(d).
- Audit: [backend audit](../reports/code-reviewer-261130-0924-backend-refactor-audit.md) F11 (privacy rule duplicated), F13 (player results query shape).
- Rules: [code-standards](../../docs/code-standards.md) "Xếp hạng và hồ sơ công khai (phase 10)".
- Overlap: VTTF [02a](../261204-1108-vttf-boss-feedback-priorities/phase-02a-units-catalog-player-unit-history-and-entry-unit.md) edits `public-player-profile.query.ts` and `public-player.serializer.ts` (unit fields).

## Current behaviour (verified)
- The "public profile" rule `isActive && isPublicProfile && !mergedIntoId` is written 5 times: `public-players.query.ts:15` (`PUBLIC_PROFILE_WHERE`) and `:36` (raw SQL), `public-player.serializer.ts:22`, `public-bracket.serializer.ts:59`, `public-player-profile.query.ts:51` (raw SQL), `public-claim-view.ts:29`. Two player select shapes: `public-bracket.query.ts:9-11` (`PLAYER_SELECT`) and `public-player.serializer.ts:5-16` (`PUBLIC_PLAYER_SELECT`), plus `public-player-brief.ts:7`.
- `player-lookup-visibility.ts:16-24` is a **different** rule (public somewhere: profile or confirmed public entry). It is not merged into the profile predicate.
- Results tab: `findMany` + `count` with `Promise.all` over `publicPlayerResultsWhere` (`public-player-results.query.ts:20-29`), an OR across `side1Entry`/`side2Entry` → competitor → pair relation filters (`public-player-results-where.ts:4-22`). The profile runs two more counts with the same shape (`public-player-profile.query.ts:59-60`).
- Indexes that the reshaped query needs already exist: `Match(side1EntryId)`, `Match(side2EntryId)` (`draws-and-matches.prisma:181-182`), `Entry(competitorId)`, `Competitor.playerId` unique, `Pair(playerAId, playerBId)` unique and `Pair(playerBId)`.

## Requirements (→ phase-40 numbers)
1. **(req 7c)** New `apps/api/src/modules/public-scope/public-player-privacy.ts` exporting:
   - `PUBLIC_PROFILE_WHERE` (moved; `public-players.query.ts` re-exports it so existing imports keep working);
   - `publicProfileSql(alias)` → `Prisma.sql` fragment for raw queries;
   - `hasPublicProfile(p)` and `publicProfileSlug(p)` (slug or null);
   - `PUBLIC_PLAYER_NAME_SELECT` (id, fullName, fullNameEn, publicDisplayName, club, isPublicProfile, isActive, mergedIntoId); `PLAYER_SELECT` and `PUBLIC_PLAYER_SELECT` spread it.
2. **(req 7c)** Every definition listed above uses the module. `toPlayerName` and `toPublicPlayer` keep their names, signatures and output; callers (`public-entries.query.ts`, `public-team-page.query.ts`, `public-tie-detail.ts`, `account-matches.service.ts`) are not edited.
3. **(req 7c)** Test all public entry points with one privacy matrix (below).
4. **(req 7d)** Add `publicPlayerEntryIds(db, playerId)` in `public-player-results-where.ts`: one query for the player's entry ids (singles competitor, or pair as A or B; no status filter, as today). Add `publicPlayerResultsByEntriesWhere(entryIds)` = public scope + `OFFICIAL` + not voided + `OR [side1EntryId IN ids, side2EntryId IN ids]`. Wins/losses: one `groupBy` on `winnerSide` per side, or two counts on the indexed columns.
5. **(req 7d)** Results tab and profile record use the entry-id shape; list and count run in one `$transaction`. Existing `publicPlayerResultsWhere`, `publicPlayerOutcomeWhere`, `publicPlayerSideWhere` stay exported unchanged (kept for upcoming, account matches, and as the reference in the equality test).
6. **(req 7d)** Evidence: on a representative fixture, results, totals, wins and losses are identical between the old and new shapes; record `EXPLAIN (ANALYZE, BUFFERS)` of the hand-written SQL equivalent of both shapes and the number of statements per request in the phase result. No production-size performance claim.

## Decisions taken
- No switch: privacy output and results output are unchanged (tests prove equality); this is structure and query shape only.
- No migration: the needed indexes exist. If EXPLAIN on the fixture shows a sequential scan that an index would fix, stop and report; do not add a migration in this phase.
- `lookupVisiblePlayerWhere` stays separate (different rule), with a comment pointing at the profile predicate.

## Related code files
- **Create:** `apps/api/src/modules/public-scope/public-player-privacy.ts` (+ `.test.ts`) · `apps/api/test/public-profile-privacy-matrix.e2e-spec.ts` · `apps/api/test/public-player-results-query-shape.e2e-spec.ts`.
- **Modify:** `apps/api/src/modules/public-players/{public-players.query.ts,public-player.serializer.ts,public-player-profile.query.ts,public-player-results-where.ts,public-player-results.query.ts}` · `apps/api/src/modules/public-competition/{public-bracket.serializer.ts,public-bracket.query.ts}` · `apps/api/src/modules/public-account/{claims/public-claim-view.ts,common/public-player-brief.ts}`.
- **Must not touch:** `public-tie-detail.ts` (VTTF 02e), `public-entries.query.ts`, `public-team-page.query.ts`, `account-matches.service.ts`, `public-player-upcoming.query.ts`, `player-lookup-visibility.ts` (comment only allowed), Prisma schema, every file in 40a/40b/40d/40e.
- **V2 overlap:** `public-player.serializer.ts`, `public-player-profile.query.ts` are 02a files. **Order: 02a first, then 40c rebased on main.** 02b/02c/02d/02e do not touch these files.

## Implementation steps
1. Write the privacy matrix and the equality e2e on main (after 02a); both green on main except new-helper imports.
2. Create `public-player-privacy.ts` + unit test; switch each definition; keep exports.
3. Add the entry-id helpers; switch results tab and profile record; `$transaction` for list + count.
4. Run EXPLAIN on the fixture DB (`_test`) through a small script in the e2e (`$queryRawUnsafe('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ...')` on the SQL equivalents); write the plans and statement counts into the phase result.
5. Checks, then tester and code-reviewer.

## Tests
**E2E** `public-profile-privacy-matrix.e2e-spec.ts` (real Postgres): players in 4 states (public; private; inactive; merged into a public player) × entry points: player list, profile (null / redirect), results, upcoming, bracket side name, match card, entries list, team roster, claim view. Expect slug and photo only for the public, active, unmerged player; legal name hidden when a display name exists.
**E2E** `public-player-results-query-shape.e2e-spec.ts`: fixture with one player in singles and as pair A and pair B across 2 events (one unpublished, one cancelled, voided and non-official matches): old vs new shapes return the same ordered ids, total, wins, losses for pages 1–2; the results request issues one entry-id query plus one transaction.
**Unit** `public-player-privacy.test.ts`: predicate truth table, slug null cases, SQL fragment text.
**Regression:** `public-players`, `public-player-names`, `public-player-upcoming`, bracket/entries/team page specs (`public-competition*`, `team-*public*`), `account-matches*`, `player-claims*`, `public-site`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm turbo run lint typecheck --filter @kamito/api
pnpm --filter @kamito/api exec vitest run src/modules/public-scope test/public-profile-privacy-matrix.e2e-spec.ts test/public-player-results-query-shape.e2e-spec.ts test/public-players.e2e-spec.ts test/public-player-names.e2e-spec.ts test/public-player-upcoming.e2e-spec.ts
pnpm --filter @kamito/api test   # full API run before merge (shared public paths)
```

## Success criteria
- `grep -rn "isPublicProfile" apps/api/src/modules/public-*` shows only the privacy module, selects and the claim/admin write paths.
- Matrix green for every entry point; equality test green; EXPLAIN plans and statement counts recorded with environment and row counts.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| A caller relied on the bracket `PLAYER_SELECT` shape | L×M | select is spread from the shared one with the same keys; typecheck plus matrix |
| Entry-id list is large for a long career | L×L | ids are per player (tens to hundreds); `IN` on an indexed column |
| Rebase conflict with 02a in two files | M×L | 40c starts after 02a merges; edits there are one-line predicate swaps |
| Fixture EXPLAIN misread as production evidence | M×L | result states fixture size and that no production claim is made |

## Security
- Privacy is the point: the matrix covers every public entry point and the merged/inactive/private states. No new fields leave the API.

## Rollback
Revert the branch commit. No schema or setting.

## Next steps
- 40e documents the privacy module under "Xếp hạng và hồ sơ công khai" in `code-standards.md`.

## Unresolved questions
- Should `public-player-upcoming.query.ts` also use the entry-id shape? Default: no (5-row `take`, status filter; not in F13).
