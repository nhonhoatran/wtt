# Phase 04c-1 report: point-by-point live scoring, API and data

Worktree `F:/wtt-wt/v4-04c1`, branch `v4/04c-1` (from `v4/04a` 91e3027). Not pushed, not merged.
Spec: `phase-04c-1-live-point-scoring-api-and-data.md`. UI is 04c-2 (nothing in admin/client was touched except one audit label).

## Commits
1. feat(engine): pure live point-state reducer and live scoring contract
2. feat(db): MatchPoint log, Event.liveScoringMode, migration `20261207130300_add_live_point_scoring`, rollback rehearsal script
3. feat(api): point-by-point live scoring (point log, desk sync, public live score, event switch)
4. docs(plan): this report + phase status (final commit; sha in the hand-back)

## What was built
- **Schema** (`live-scoring.prisma`, new): enums `LiveScoringMode`, `MatchPointKind`; table `MatchPoint` (unique `(matchId,seq)` and `(matchId,clientKey)`, cascade with the match); `Event.liveScoringMode` default `GAME`; relation line `Match.points`. CHECKs `MatchPoint_shape_check`, `MatchPoint_seq_check`. Additive; rollback SQL in the migration comment block.
- **Engine** `live-point-state.ts` (pure, in `competition-engine` so a mobile app can reuse it): `liveGameState`, `applyItem` (phone optimistic view, POINT/SET), `finishedGames`, `decided`, `currentGameOf`.
- **Contract** `shared/live-scoring-contract.ts`: `LIVE_SCORING_MODES`, `livePointItem` / `livePointsBody` (zod; batch 1..50, duplicate clientKey in one batch refused), `AdminLiveState`, `PublicLiveScore`, error codes.
- **API** `modules/live-scoring/`:
  - `POST /admin/matches/:id/points` (`matches.update`), `GET /admin/matches/:id/live` (`matches.read`).
  - `live-point.service.ts` `LivePointService.apply`: one `CommittedWriteRunner` tx (30 s), `loadMatchLocked(..., null)` (Draw -> Group -> Match lock order kept), `assertMayWrite` (umpire scope, 403 `MATCH_NOT_ASSIGNED`), switch check (409 `LIVE_SCORING_OFF`), tie refused (409 `LIVE_SCORING_UNSUPPORTED`), idempotency by `(matchId, clientKey)` (known keys are skipped), per-item `expectedSeq == lastSeq` and `gameNo == finished+1`, auto-start on the first non-UNDO item (`assertReady`, busy warnings, audit `match.start` `via:'points'`), game end -> single `applyProgressGames` call at the end of the batch (one version bump, one `match.saveProgress` audit with `via:'points'`), UNDO of a game-ending point removes the Game row through the same path.
  - 409s carry `state` (added `state` to the error filter `DETAIL_KEYS`).
  - Public `GET /public/events/:slug/matches/:matchNo/live` (`LiveScoreQuery`, `publicScope.match`, null when not found). Fields exactly: `matchNo, status, mode, games1, games2, games, current, seq, updatedAt`. `current` only for POINT + LIVE. No user ids, no clientKey.
- **Extraction (no behaviour change)**: `match-progress-apply.ts` `applyProgressGames` (delete/create games, version +1, `match.start` + `match.saveProgress` audits) and `startMatchByPoints`; `saveProgress` now calls the core, its e2e is unchanged and green. `match-lock.ts`: `expectedVersion: number | null`.
- **Desk override**: `live-desk-sync.ts` `appendDeskSync` / `appendDeskReset`, no-op unless the event is POINT. Called from `saveProgress`, `unStart`, and `MatchReopenService.reopen` (the reopened match plus every match reset by the cascade).
- **Events**: `liveScoringMode` in `updateEventBody` (zod enum), event list select, so view/PATCH/audit (`event.update`) work with the existing path.
- Cache: `route-tag-coverage` `POST /admin/matches/:id/points -> match.saveProgress`. Tags are enqueued only when the write started the match or saved a game; plain points enqueue nothing (spectators poll the 2 s endpoint).
- Audit label `match.point.set` added to the admin label map (one line).

## Decisions (open options, recommended picked)
- Q1 no auto-confirm when decided (lead decision); umpire presses "Chot" through the existing confirm route.
- Q2 team ties refused (409 `LIVE_SCORING_UNSUPPORTED`), later.
- Auto-start is a separate version bump from the first game end (start +1, game end +1); a batch that ends two games writes once (+1) with both games.
- `canEnter` stays true for a decided LIVE match (UNDO of a mistaken last tap must still work); the phone hides point buttons using `decided`.
- UNDO cannot cross a desk SET (`NOTHING_TO_UNDO`): the desk row is the baseline; desk wins.
- `GET /admin/matches/:id/live` is readable with `matches.read` by any role like the existing match detail; `canEnter` folds in the umpire scope.
- A racing retry cannot hit a unique violation: the match row lock serialises the writers and the second one sees the known key. No P2002 catch needed (a catch inside a Postgres tx would be unusable anyway).
- `SET` on the current game only (`gameNo == finished+1`); overrun scores -> 422 `SCORE_INVALID`.

## Deviations from the spec file list
- `reopen-apply.ts` not edited: the desk SET for reset matches is done by the caller from the returned `resets` (keeps the 04b hot file untouched). `event-write-data.ts` not edited: the spread already carries the new key. `live-point-dtos.ts` not created: the body schema lives in shared (`livePointsBody`). `match-results.module.ts` not edited: the new module imports `GroupsModule` itself and `CommittedWriteRunner`/`AuditService` are global.
- No code deleted.

## Migration rehearsal (`_test` DB `kamito_tt_w1p39_test`, target verified `_test` before each command)
- `migrate deploy` (main + 04a + this): ok.
- `node scripts/rehearse-v4c-rollback.mjs`: seeds a POINT event, a match, 2 Game rows and 4 MatchPoint rows (POINT, UNDO + undone POINT, desk SET) in one tx, runs the rollback SQL, verifies enums/table/column/migration row gone and the match + games intact, then rolls the whole tx back: PASS.
- `--cycle`: committed rollback with those rows, `prisma migrate deploy` again, verifies saved games kept, event back to `GAME`, point log empty, removes seed rows: PASS.
- `prisma migrate diff --from-config-datasource --to-schema`: "No difference detected"; `migrate status`: up to date.
- Seed uses `session_replication_role = replica` (transaction-local, test DB superuser) so no full draw is needed; the script refuses anything but localhost `*_test` with `MIGRATE_CONFIRM_TARGET`.

## Tests
- F tests (new files, red on HEAD by construction because routes, columns and exports do not exist there): `live-point-state.test.ts` (12), `live-scoring-contract.test.ts` (4), `live-point-scoring.e2e-spec.ts` (14), `live-point-desk-override.e2e-spec.ts` (5).
- e2e covers: GAME event refuses and shows mode; PATCH event switch + audit + 422 on bad value; first point auto-start with audit `via points`; one Game row / one version bump / one saveProgress audit per game; replay is a no-op; stale seq and wrong game 409 with `state`; all-or-nothing batch; undo across game end removes the Game row and exhausts to `NOTHING_TO_UNDO`; SET baseline + audit + completing SET + overrun 422; decided -> `MATCH_ALREADY_DECIDED`, confirm through the existing route, then `MATCH_STATE_INVALID`; umpire of another table 403, desk unscoped; two phones same seq (one 200, one 409) and racing identical batch (written once); public endpoint keys, no clientKey, OFFICIAL has no current, unknown -> null; team tie refused; request-shape 404/422; desk save-progress mid-game -> SET + phone 409 shows desk score + undo blocked; un-start -> game 1 0-0; reopen -> SET, desk trims games, points resume; forced reopen resets a later point-scored match -> SET there too; GAME event: desk hooks write nothing.
- Regression run in the gate: `match-results`, `match-concurrency`, `match-progress-auto-start`, `public-matches`, `cache-tags-coverage`, umpire W6 e2e, group standings all in the full API suite.
- Gate: `pnpm turbo run lint typecheck --filter '...[main]'` green (17/17). Tests: see result line below.

Result: `pnpm turbo run test --continue --filter '...[main]'`: api 271 files / 1663 tests passed (1 file, 2 tests skipped, pre-existing), client 77 files, shared 48 files, worker 23, ranking-engine 3. competition-engine: 49 files / 488 tests green when run alone; under the parallel turbo run two wall-clock perf tests (`group-place-unit-exchange` 300 ms, `group-placement-properties` 200 ms) tripped on load in two separate runs, unrelated to this phase (no engine file they touch changed).

## Browser specs to run (lead; not run by me)
This phase adds no UI. Affected only through shared payloads: event form (new `liveScoringMode` field on the event view; no form field yet, 04c-2), admin audit-log label list. Suggest the admin full-flow suite (`vite.full-flow.config.ts`) and `tests/e2e/event-pages.spec.ts` / `matchday-refresh-and-board.spec.ts` as smoke; no diff expected.

## Docs note for docs-manager
- `docs/match-results.md`: new routes `POST /admin/matches/:id/points`, `GET /admin/matches/:id/live` (body, item rules, batch 1..50, idempotency by clientKey, `expectedSeq`, 409 codes `LIVE_SCORING_OFF`, `LIVE_SCORING_UNSUPPORTED`, `POINT_SEQ_CONFLICT`, `MATCH_ALREADY_DECIDED`, `NOTHING_TO_UNDO`, `state` in error body); only game ends write `Game` rows via the save-progress core (`via:'points'`); desk save-progress / un-start / reopen append a SET in POINT mode; audit `match.point.set`; `match-lock` null version.
- `docs/auth-and-rbac.md`: points use `matches.update` + `assertMayWrite` (umpire own table).
- `docs/public-site.md` (Du lieu va cache): `GET /public/events/:slug/matches/:matchNo/live`, shape, no tag; client should poll with a 2 s revalidate (04c-2).
- `docs/cache-revalidation.md`: `POST /admin/matches/:id/points` -> `match.saveProgress` only when a match starts or a game is saved.
- Event settings: `liveScoringMode` GAME (default) | POINT.
- Changelog: "Cham diem tung qua (API va du lieu)"; rollback SQL in the migration.

## Open items / concerns
- Lock contention with 8 parallel tables on group draws was not measured (spec risk row); each point tx is a handful of statements. Fallback documented in the spec.
- The reopen SET is appended also for a tie in a POINT event (harmless row, ties are refused for points).
- 04b: `finishedAt` should be set where the deciding game is written; the hook point is `applyProgressGames` in `match-progress-apply.ts` (small, single place) and `startMatchByPoints`.
- Flaky unrelated: wall-clock perf tests in competition-engine fail under parallel turbo load, pass alone.

## Fix round 1 (review `code-reviewer-261207-p04c-1.md`, 7.5/10)
- **H1 (blocked, lead decision):** `PATCH /admin/events/:id` changing `liveScoringMode` returns 409 `LIVE_SCORING_MODE_LOCKED` while the event has a LIVE match. `assertModeSwitchable` takes the Event row `FOR UPDATE` then counts LIVE matches; the point service and the desk hooks read the mode through `readLiveScoringMode` (`FOR SHARE`, taken after the match lock), so a switch and a write on the same event serialise (no cycle: the switch takes no match lock). Residual: a plain `start` (no games) racing a switch is harmless, the log is empty. Defensive: a POINT item is refused with `POINT_SEQ_CONFLICT` + state when the log's game in play is already over but no Game row holds it; a SET repairs it. e2e for both.
- **M1:** `appendDeskSync` keeps the log's unfinished in-play score when the desk sent no partial for that game (the SET row is still appended so `seq` advances); a trim that leaves a finished log game gives 0-0. e2e: phone 4-2 in game 2, desk corrects game 1, phone still 4-2.
- **M2:** `MatchPoint_shape_check` fixed in the migration file (`IS NOT NULL` per branch). DB brought to the new file with the committed `--cycle` rehearsal (rollback with rows, `migrate deploy`), `migrate diff` "No difference detected", status up to date. e2e: raw POINT without side, SET without score1/score2 and side 3 are rejected.
- **Q3:** `GET /admin/matches/:id/live` for an UMPIRE is limited to matches it may write (403 `MATCH_NOT_ASSIGNED`); other `matches.read` roles unchanged. e2e.
- **L1:** admin state and public live read inside one `RepeatableRead` transaction. **L2:** public live returns `data: null` for a team tie (e2e). **L3:** `MATCH_STATE_INVALID`, `LIVE_SCORING_OFF` and `LIVE_SCORING_UNSUPPORTED` from the points route carry `state` (e2e for the first two). **L6:** `live-point-scoring.e2e-spec.ts` split into `live-point-scoring` (150 lines) and `live-point-scoring-decide-and-public` (about 120), shared fixture in `support/live-point-world.ts`; fix-round tests in `live-point-guards.e2e-spec.ts`. **L7:** engine `isPlayableScore` (a SET is refused when one more point would overrun, e.g. 11-11 with win-by-1; code `GAME_SCORE_UNREACHABLE`), 2 unit tests.
- **Requirements for 04c-2 (L4, L5):**
  - The phone queue must drop its own queued items once its local `decided()` is true: a point after match point makes the whole batch `MATCH_ALREADY_DECIDED` (all-or-nothing) and would retry forever; `applyItem` on a finished game returns the same state, so do not queue that tap.
  - After a desk reopen of a decided match the deciding tap cannot be undone from the phone (the reopen's desk SET blocks UNDO); the desk trims the games with save-progress, then points resume. Show the live game in the desk drawer.
  - Do not put the public live endpoint behind a long tag-invalidated cache; poll with about 2 s revalidate.
- **04b hand-off, the three places a match becomes LIVE:** (1) the `start` route (`match-result.service.ts`), (2) the auto-start branch of `applyProgressGames` (`match-progress-apply.ts`, used by save-progress and by points when a game ends from SCHEDULED, though points normally start first), (3) `startMatchByPoints` (`match-progress-apply.ts`). A game-ending write that decides the match goes through `applyProgressGames` (save-progress and points). `finishedAt`/forecast hooks must cover all three; `match-progress.service.ts` was restructured here (expect a merge conflict if 04b edits it).
- Gate: lint/typecheck 17/17 green; tests see line below.

Result: `turbo run test --continue --filter '...[main]'` 12/12 tasks green (api 273 files passed, 1 skipped as before; competition-engine passed in this run, incl. 14 live-point-state tests).

## Fix round 2 (re-review 8/10)
- **N1:** `readLiveScoringMode` uses `FOR KEY SHARE` (still conflicts with the switch's `FOR UPDATE`, not with ordinary Event updates). `assertModeSwitchable` now runs last in `EventsService.update`, after the sub-event-locking steps. Race e2e (`live-point-round2`): phone point + desk save-progress + `PATCH {timezone}` in parallel, 8 rounds, only 200 or `409 POINT_SEQ_CONFLICT` allowed. Checked that the same test fails with `FOR SHARE` (40P01 `CONCURRENT_UPDATE_RETRY`) and passes with `FOR KEY SHARE`.
- **N2:** `appendDeskSync(tx, matchId, previous, games, ...)` keeps the log's in-play score only when the match's finished-game count before the write equals `gameNo - 1`; otherwise 0-0. e2e: phone 6-4 in game 2, desk saves game 2 as 11-5, desk trims it, phone sees 0-0.
- **N3:** the switch lock counts only `isVoided: false` LIVE matches (e2e: voided LIVE match does not lock).
- **N4:** save-progress, in POINT mode only, refuses an in-play game that points can never finish (422 `SCORE_INVALID`, issue `GAME_SCORE_UNREACHABLE`) via `assertDeskGamePlayable`; GAME mode unchanged. e2e with a win-by-1 format on the draw: 11-11 refused, 10-10 accepted, 11-11 accepted in GAME mode.
- **Info for 04c-2:** `POINT_SEQ_CONFLICT` after the drift guard (log says the game is over, no Game row) is not cleared by a resync; only a SET (from the phone or the desk) repairs it, so the phone must offer a SET instead of an auto-resync loop. The public live read is an interactive RepeatableRead transaction: keep it behind about 2 s revalidate.
- **Operational note:** the 04c-1 migration file was edited in place before merge. Prisma does not detect a changed checksum, so any database that applied the old file keeps the NULL-permissive CHECK. Only test DBs could have it: `kamito_tt_w1p37b_test` has the new checksum, `kamito_tt_w1p39_test` was cycled in round 1. Any other DB that applied it must be re-cycled (rollback SQL from the migration, then `migrate deploy`) or reset.
- **04a merge:** `v4/04a` fix round 2 (54abc42: non-ASCII YouTube handles, camera icon hidden in print, `www.vm.`/`www.vt.tiktok.com` refused) merged into this branch, clean.
