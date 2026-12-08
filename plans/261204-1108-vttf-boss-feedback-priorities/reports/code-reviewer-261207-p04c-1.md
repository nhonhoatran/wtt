# Code review: phase 04c-1 (point-by-point live scoring, API and data)

Branch `v4/04c-1`, range `91e3027..38662c2` (commits 2a626fb, c120920, 644fba1, 38662c2). 04a commits not reviewed.
Spec: `phase-04c-1-live-point-scoring-api-and-data.md`, dev report `fullstack-developer-261207-p04c-1.md`.

**Score: 7.5/10.** The reducer is correct and small, the extraction from save-progress changes nothing, the lock order holds, idempotency works, and the public endpoint is scoped and leaks nothing. The main gap is that the point log and the `Game` rows can drift apart. Turning the event switch on or off while a match is LIVE does this, and so does a desk correction of an earlier game. All three findings below were reproduced on the real API.

Counts: Critical 0 · High 1 · Medium 2 · Low 7 · Info 5.

## Scope
- 36 files, +1444 / -22. New module `apps/api/src/modules/live-scoring/*`, engine `live-point-state.ts`, shared `live-scoring-contract.ts`, migration `20261207130300_add_live_point_scoring`, `match-progress-apply.ts` (extracted), hooks in `match-progress.service.ts` / `match-reopen.service.ts`, public route, event field, rehearsal script, two e2e specs.
- Scout: every writer of `Game` rows or of `Match.status` was listed (`game.deleteMany` / `status: 'SCHEDULED'`): save-progress, un-start, confirm, amend, reopen and reopen-apply cells, draw-derived-sync BYE, tie rubbers. Of these, only the event switch rewrites games behind the log's back (H1). Confirm and amend leave the match OFFICIAL, and a later reopen syncs the log.

## High

### H1. Turning the event switch on or off while a match is LIVE leaves the log out of step with the saved games: the score is wrong, a game can be overwritten, and a game can become impossible to finish
`apps/api/src/modules/events/event-dtos.ts:83` (switch has no guard), `live-point-view.ts:16-25`, `live-score.query.ts:36-46`, `live-point.service.ts:122-135`.
`appendDeskSync` is a no-op in GAME mode, and nothing appends a SET when the mode changes. Once the mode is POINT again, the phone and the public endpoint rebuild the current game from a log that no longer matches the `Game` rows.
Reproduced with a scratch e2e against the real API (best of 5, 11 points, win by 2):
- **C (one flip, the likely case):** in GAME mode the desk saves game 1 as a partial 5-3 (the match starts), then the organiser switches the event to POINT. The phone sees `current 1: 0-0` while the saved row says 5-3. After 11 taps the game is saved as **11-0** and the desk's 5-3 is silently replaced.
- **B (two flips):** the phone finishes game 1 at 11-3, which writes a `Game` row. The event goes to GAME, the desk clears the games (save-progress `[]`), and the event goes back to POINT. The state now shows `games: [], current 1: 11-3`. Each further point for side 1 gives **12-3, 13-3, ...**, an overrun that `checkGame` never treats as finished, so the game cannot end that way, and the public live endpoint shows that illegal score.

Fix (either one):
1. Inside the event update transaction, when `liveScoringMode` changes, append a desk SET for every LIVE, non-tie match of the event. Use `currentGameOf(games)` and write it whatever the mode is: split `appendDeskSet` out of the `isPointMode` gate. When switching to GAME, the SET can be skipped, but the switch back to POINT must write one.
2. Or refuse the switch with 409 while the event has LIVE matches. This is simpler, and the 04c-2 event form can explain it.

Also make the read side defensive: if `liveGameState(log, current).gameOver` is true but the game is not among the saved games, the log and the rows disagree. In that case `apply` should return `POINT_SEQ_CONFLICT` or require a SET instead of adding points.

## Medium

### M1. A desk correction to an earlier game resets the game in play to 0-0
`apps/api/src/modules/live-scoring/live-desk-sync.ts:16-21`, called from `match-progress.service.ts` save-progress.
Points do not bump `Match.version`, so the desk drawer's version is still current while the phone is mid-game. Any save-progress then writes a SET of "the desk's partial game or 0-0". The drawer only knows the `Game` rows, so it never sends the phone's in-play score. Reproduced: the phone finishes game 1 at 11-3 and has game 2 at 4-2; the desk corrects game 1 to 11-4; the phone resyncs to **game 2: 0-0**, and the 4-2 is lost from what the phone and the public see. The spec says the desk wins, but here the desk never said anything about game 2. P11 auto-save makes this easy to trigger: any edit to an earlier cell does it.
Fix: in `appendDeskSync`, if the desk's finished-game count equals the log's current `gameNo - 1` and the desk sent no partial game, keep the log's current score in the SET. Still append the row so that `seq` advances and phones resync. 04c-2 should also show the live game in the drawer.

### M2. `MatchPoint_shape_check` accepts NULL `side` and NULL scores
`packages/db/prisma/migrations/20261207130300_add_live_point_scoring/migration.sql:43-47`.
`"side" IN (1, 2)` and `"score1" >= 0` evaluate to NULL when the column is NULL, and a CHECK that evaluates to NULL passes. Reproduced: a raw insert of a `POINT` with `side` NULL and a `SET` with `score1` NULL were both **accepted**, while `side = 3` was rejected (23514). The application always fills these columns, so nothing breaks today. But the constraint does not enforce what the spec and the schema comment say, and fixing it after merge means another migration.
Fix: `"side" IS NOT NULL AND "side" IN (1,2)`, `"score1" IS NOT NULL AND "score2" IS NOT NULL AND ...`, or wrap each branch in `( ... ) IS TRUE`.

## Low
- **L1. A read can mix two states for one poll.** `live-point.service.ts:40-45` (`state()`) and `live-score.query.ts` (nested include = several statements) read under READ COMMITTED. If a game-ending point commits between the match read and the log read, `current` shows the finished game (e.g. 11-9) as the game in play. It only lasts one poll. Fix: use `isolationLevel: 'RepeatableRead'` for `state()`, and accept or document the public case.
- **L2. The public live endpoint gives a team tie in a POINT event `current: {gameNo: 1, 0-0}` while it is LIVE.** `live-score.query.ts:36` does not check `teamFormat`. Ties have no point log and no `Game` rows. Fix: select `subEvent.teamFormat` and set `current` to null for ties.
- **L3. Not every 409 carries `state`.** `MATCH_STATE_INVALID` (match OFFICIAL / BYE / voided, `live-point.service.ts:71`) and `LIVE_SCORING_OFF` (`:56`) do not, although the spec says 409s carry `state` so the phone resyncs without a GET. The phone needs a GET after an OFFICIAL race. Fix: pass `initial` to these too, after moving its construction above the checks.
- **L4. One extra tap after match point rejects the whole batch,** including the deciding game: `MATCH_ALREADY_DECIDED` rolls everything back (all-or-nothing). Offline, the 04c-2 queue must drop items once its own `decided()` is true, or it will retry the batch forever. `applyItem` also returns the old `lastSeq` for a point on a finished game (the engine test asserts `toBe(over)`), so the phone must not queue that item. Record this as a 04c-2 requirement.
- **L5. After a reopen of a decided match, the phone cannot undo the deciding tap.** The reopen appends a desk SET at `finished+1` (e.g. game 4 or 6 at 0-0), and that SET blocks `UNDO`. The desk has to trim the games through save-progress. This is the documented design, but say it in `docs/match-results.md`.
- **L7. With win-by-1 formats, a SET can leave the game impossible to finish.** `live-point.service.ts:124-125` only refuses `GAME_SCORE_INVALID` and `GAME_OVERRUN`. With `winBy` 1 (allowed: `match-format-dtos.ts:17` permits 1..5), a SET such as 11-11 or 12-12 is `GAME_MARGIN`, so it is accepted, although points can never produce it. Every point after it is an overrun (12-11 → `GAME_OVERRUN`), so the game never ends and the public site shows 12-11, 13-11, and so on. The brute-force check found 113 such SET baselines for winBy 1 and none for winBy 2 to 5. Fix: when `winBy === 1`, refuse a SET where both scores are at least `pointsPerGame`. More generally, refuse a SET from which one more point would be an overrun.
- **L6. File size.** `apps/api/test/live-point-scoring.e2e-spec.ts` has 250 lines, over the 200-line limit. Every source file is under 200.

## Info
- **Extraction is behaviour-neutral.** Comparing the removed lines with `applyProgressGames`: same statements in the same order, same audit payloads, and `via` is only added for points. GAME-mode save-progress, un-start and reopen do one extra `SELECT` each for the mode (`isPointMode`).
- **Three start paths.** The match is started in the start route, in the `applyProgressGames` auto-start branch, and in `startMatchByPoints`. 04b (`finishedAt`/`startedAt` hooks) must cover all three. 04b also edits `match-progress.service.ts`, which this phase restructured, so expect a merge conflict there. `reopen-apply.ts` was left untouched.
- **Same `clientKey` with a different payload is skipped silently.** This heals itself: the phone's next item hits `POINT_SEQ_CONFLICT` and resyncs.
- **Locking.** Every point locks the Draw row and all of its Groups, so every table playing in one draw is serialised. At about 1 point/s across a venue, each short transaction is negligible. It was not measured with 8 tables, which is an open item from the spec.
- **Rehearsal `--cycle`** commits DDL (it drops `MatchPoint`) on the shared `_test` DB. Run it only when no other agent is using that DB.

## Checklist results
- Concurrency: points take Draw → Group → Match via `loadMatchLocked(…, null)`. The desk's `appendDeskSet` runs under the same match lock (reopen cascades use `loadMatchLockedAcrossDraws`), so `seq` cannot collide. A racing identical batch is written once (e2e). Auto-start and a game end in one batch give +2 versions; this is documented.
- Error boundaries: every throw happens inside the transaction, so it rolls back. No P2002 is reachable through the lock.
- Auth: POST requires `matches.update` + `assertMayWrite`; GET requires `matches.read`, with `canEnter` folding in the umpire scope. Public: `SsrInternalGuard` + `publicScope.match` (published event and draw, no BYE). The response has no ids, no `clientKey` and no `createdById`.
- `state` detail key: only `live-point-errors.ts` sets it (grep). `AdminLiveState` has no PII.
- Migration: additive. The column default is `GAME`. The rollback order (table → kind enum → column → mode enum → migration row) is correct.
- Cache: plain points enqueue nothing. A start, a game end, or an undo across a game end enqueues the `match.saveProgress` tags (the same set as `match.start`). `ROUTE_TAG_RULES` has the route. The live endpoint is untagged, so 04c-2 must not put it behind a long, tag-invalidated `publicGet` TTL; poll it with a ~2 s revalidate.
- Reducer vs GAME mode: a game ends exactly when `checkGame` returns null, the same function confirm uses. A brute-force check (targets 5, 11 and 21, winBy 1 to 5) found that from any score reachable from 0-0, one more point gives either an unfinished score or a finished one, never an overrun. `validateProgressGames` is run again before the write. A finished point-built match therefore validates in GAME mode, except in the H1 drift case and the L7 SET case.

## Tests run (worktree, `_test` DB `kamito_tt_w1p39_test` checked before each run)
- `pnpm turbo run lint typecheck test --continue --filter '...[main]'`: 23/24 tasks green. Lint and typecheck: all 12 were turbo cache hits on the same inputs, so they passed.
  - api: 271 files / 1663 tests passed (1 file and 2 tests skipped, pre-existing). This includes `live-point-scoring` (14), `live-point-desk-override` (5), `match-results`, `match-concurrency`, `match-progress-auto-start`, `match-reopen*`, `public-matches` and `cache-tags-coverage`.
  - Also green: client 77/436, shared 48/369, worker 23/142, ranking-engine 3/43.
  - competition-engine failed 2 tests under parallel load, both wall-clock: `group-placement-properties` took 1147 ms against a 1000 ms limit, and `group-placement-large-shapes` hit the 5 s timeout. Run alone (`pnpm exec vitest run` in the package), it is **49 files / 488 tests green**. Neither test touches files changed in this phase. These are flaky perf tests, not regressions.
- Scratch e2e probe against the real Nest app and the real database, with no worktree edits: four cases, A (M1), B and C (H1) and D (M2), all reproduced as described above. The probe cleaned up its fixture, and case D ran in a rolled-back transaction.
- A brute-force check of the reducer's game-end rule (same logic as `checkGame`, targets 5, 11 and 21, winBy 1 to 5) found L7.

## Unresolved questions
1. H1: should the switch be blocked while matches are LIVE (simpler), or should it sync the log (fits better on match day)?
2. M1: is "desk wins" meant to cover games the desk did not touch? The proposed fix keeps the live score when the desk sent nothing for the game in play.
3. Should `GET /admin/matches/:id/live` stay readable by every `matches.read` role (it matches match detail today), or should umpires be limited to their own tables?

## Re-review (fix round 1)

Range `cca4bcf..8cebf4a` (fix commit 8cebf4a). HEAD `eece179` merges the 04a fix round; it touches no 04c-1 file, and the 04c-1 tests stay green after it.

**Score: 8/10.** Every earlier finding is fixed, and the new e2e covers each fix. The new `FOR SHARE` on the Event row brings in one regression: a deadlock with event edits that lock sub-events (N1, reproduced). The other new findings are Low.

### Earlier findings: verified
| Item | Verdict | Evidence |
|---|---|---|
| H1 switch while LIVE | Fixed | `assertModeSwitchable` takes Event `FOR UPDATE`, then counts LIVE matches. All mode readers (points, save-progress, un-start, reopen) read through `readLiveScoringMode` (`FOR SHARE`) after they set LIVE, so either order is safe under READ COMMITTED. The `start` route does not lock the mode. If it races a switch, the result is a LIVE match with no games and an empty log, which is consistent in either mode. Confirm racing a switch only makes the switch refuse more often. The drift guard (a POINT on a game that the log shows as over is refused, and a SET repairs it) is covered by e2e. |
| M1 desk correction wipes rally | Fixed for the reported case | e2e: 4-2 kept. If the log's game is already finished, the SET is 0-0. See N2 for a stale-score case. |
| M2 NULL-permissive CHECK | Fixed | `pg_get_constraintdef` on the p37b `_test` DB shows `IS NOT NULL` in each branch. The applied checksum `ee5649c2…` equals sha256 of the file. e2e: raw inserts are refused. |
| Q3 umpire read scope | Fixed | 403 `MATCH_NOT_ASSIGNED` comes after the 404 check. Every `all`-scope role has `matches.update`, so `mayWrite: true` is unchanged. |
| L1 | Fixed | `RepeatableRead` for both the admin state read and the public live read. |
| L2 | Fixed | Ties return `data: null` (e2e). |
| L3 | Fixed | `initial` is now built before the mode and tie checks. `resolveMatchFormat`/`buildLiveState` on a tie does not throw, and the tie e2e still gives 409 `LIVE_SCORING_UNSUPPORTED`. |
| L6 | Fixed | The spec is split. Every file is under 200 lines. |
| L7 | Fixed on the phone path | `isPlayableScore` was brute-forced against "reachable from 0-0 by points" for targets 5..50, winBy 1..5, on a grid up to target+40: **1,119,755 scores, 0 mismatches**. So it neither rejects a legitimate SET nor lets a stuck one through. The desk path is not checked (N4). |

### New findings

**N1 (Medium, regression). Event edits that lock sub-events now deadlock with point and desk writes.** `live-scoring-mode.ts:12` reads the mode `FOR SHARE`, and that conflicts with the `FOR NO KEY UPDATE` that any `tx.event.update` takes. Point, save-progress, un-start and reopen lock SubEvent → Draw → Group → Match and then Event. Event PATCH (`events.service.ts:74-77`) and cancel/uncancel (`:130-132`) update the Event row first and then lock SubEvent rows: `markEventRankingDirty` for `endDate`/`eventTypeId`/cancel, and `reconvertSessionsTimezone` → `lockScheduleScope` for `timezone`. That is a cycle. It affects GAME-mode events too, because `isPointMode` takes the lock in every save-progress. Before this fix, the mode was read with a plain SELECT, so the cycle did not exist. **Reproduced** with a scratch e2e on the real API: an outside tx holds the match row, then a phone POINT (POINT mode) or a desk save-progress (GAME mode) is sent, then `PATCH /events/:id {timezone}`. In both runs Postgres reported `40P01`, the PATCH got 409 `CONCURRENT_UPDATE_RETRY` after about 1 s, and the write went through. With another interleaving, the desk auto-save or the phone batch is the one aborted. It is retryable and loses no data, but every hit costs a 1 s stall, and it can happen on match day whenever someone edits event dates.
Fix: read the mode with `FOR KEY SHARE`. That lock does not conflict with a plain Event UPDATE, but it does conflict with the switch's `FOR UPDATE`, so H1 serialisation is kept. In PATCH, call `assertModeSwitchable` after the sub-event-locking steps (as the last statement before the audit), so a PATCH that changes the mode and the timezone/dates together cannot form the cycle either. Add a race e2e like the probe.

**N2 (Low). A desk trim can bring back a stale phone score.** `live-desk-sync.ts:24-27` keeps `liveGameState(log, current.gameNo)` even when that game was not the log's game in play before the desk write. Reproduced: the phone has game 2 at 6-4. The desk saves game 2 as 11-5 (SET game 3 0-0). The desk then trims game 2. Phone and public now show **game 2: 6-4**, a score from before the desk took over. The desk deleted that game, so 0-0 is what it means. Fix (the original M1 condition): keep the log score only when the match's finished-game count before the write equals `current.gameNo - 1`, so the in-play game did not change. Otherwise SET 0-0.

**N3 (Low). A voided LIVE match locks the switch for good.** `assertModeSwitchable` counts `{ eventId, status: 'LIVE' }`. A group withdrawal under `VOID_ALL_RESULTS` (`group-withdrawal.service.ts:68`) sets `isVoided` but leaves `status` LIVE, and voided matches refuse writes, so the switch is locked for the rest of the event. Fix: add `isVoided: false`. Same NOT_BYE / published-draw scoping question as other match queries; drafts cannot be LIVE.

**N4 (Low, L7 remainder). The desk can still write a stuck baseline.** `validateProgressGames` accepts an in-play `GAME_MARGIN` game. With win-by-1, a desk partial of 11-11 becomes the SET 11-11 (`appendDeskSync`, `sentPartial`). After that, every point is an overrun that never ends the game (12-11, 13-11, …), and the new drift guard does not catch it because `gameOver` is false. Traced through the code, not run (the fixture uses win-by-2). Fix: check `isPlayableScore` on the desk's in-play game in save-progress (422 `GAME_SCORE_UNREACHABLE`), or skip the SET and keep the log.

**Info**
- **Edited migration is not detected.** With the old file's checksum (`a08d3ff2…`) put temporarily into `_prisma_migrations` on the p37b `_test` DB, Prisma 7.10 `migrate status` printed "Database schema is up to date!" and `migrate deploy` printed "No pending migrations". The checksum was then restored. Only `migrate dev` (it offers a reset) or a manual sha256 compare notices. **Operational note:** any DB that applied the old file keeps the NULL-permissive CHECK without warning, so it must be cycled (rollback + deploy) or reset. A read-only scan of all 64 local DBs, skipping p39, found the migration only in `kamito_tt_w1p37b_test` with the new checksum. The dev report says p39 was cycled. Per instructions, p39 was not inspected. No non-test DB has it.
- The drift guard answers `POINT_SEQ_CONFLICT`, but a resync does not clear that state, because only a SET does. 04c-2 must look for `state.current` being a finished score and offer a SET, or the phone's auto-resync loops. A dedicated code (e.g. `POINT_LOG_DRIFT`) would make this explicit.
- The public live read is now an interactive RR transaction (BEGIN/SET/queries/COMMIT) per poll. That is fine behind the ~2 s per-match revalidate that 04c-2 must keep.

### Tests run (worktree at eece179, `_test` DB `kamito_tt_w1p37b_test`, target checked before each DB command)
- `prisma migrate deploy` applied `20261207130300_add_live_point_scoring`. Checksum and constraint verified as above.
- API e2e: cache-tags-coverage, events, events-guards, entries-events-committed-tails, live-point-scoring, live-point-scoring-decide-and-public, live-point-guards, live-point-desk-override, match-progress-auto-start, match-reopen (3 files), draw-placement-reopen-contention, match-stream, public-matches, public-events, public-team-events, match-results, match-concurrency: **23 files / 160 tests passed**.
- Engine `live-point-state` + `match-score*`: 2 files / 47 passed. Brute-force probe of `isPlayableScore` (above).
- `turbo lint typecheck` for api, competition-engine, shared, db: 9/9 green.
- Scratch probes, with no worktree edits and fixtures cleaned up: N1 (two runs, both `40P01`) and N2.

### Recommended actions
1. N1: `FOR KEY SHARE` for mode reads, `assertModeSwitchable` last in the PATCH, and a race e2e (before merge).
2. N2, N3: one-line conditions plus an e2e each.
3. N4: refuse an unreachable desk in-play game in POINT mode, or record it as a 04c-2 drawer rule.
