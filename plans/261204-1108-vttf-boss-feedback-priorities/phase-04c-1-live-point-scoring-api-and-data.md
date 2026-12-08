# Phase 04c-1 — Point-by-point live scoring: data, engine and API (Wave V4, group V4-A)

**Status: done and reviewed (code review 7.5; re-review 8 after fix round 1; fix round 2 applied to N1–N4, no separate re-review), merged into v34/int `ce97d7e` (branch v4/04c-1 `644fba1`); not in main; integration gate pending** · **Schema migration: YES** (additive: enums `LiveScoringMode`, `MatchPointKind`; table `MatchPoint`; `Event.liveScoringMode` default `GAME`)
Cook: `/ck:cook --parallel f:\wtt\plans\261204-1108-vttf-boss-feedback-priorities\phase-04c-1-live-point-scoring-api-and-data.md`
Blocked by: V0. Parallel with 04a (file-disjoint) — **schema lane:** start step 2 after 04a's migration is committed (both edit `draws-and-matches.prisma`). 04c-2 depends on this phase.
(Phase 04c was split: 04c-1 = this file; 04c-2 = umpire UI + public display.)

## Context Links
- Plan priorities row 4c (`Event.liveScoringMode` `GAME` = today | `POINT`); gap analysis B5.
- Docs: `docs/match-results.md` (lifecycle, `save-progress`, § Khóa và đồng thời, § Revalidate, § Panel xung đột, umpire W6), `docs/auth-and-rbac.md` § Trọng tài (W6) (`assertMayWrite`, `MATCH_SCOPE`), `docs/public-site.md` § Dữ liệu và cache (`publicGet` policies), § Tự làm mới.
- Code (verified): `apps/api/src/modules/match-results/{match-progress.service.ts (saveProgress/unStart, 72 l.), match-lock.ts:14 (loadMatchLocked, expectedVersion required), match-write-runner.ts (CommittedWriteRunner + CACHE_TAGS), match-write-scope.ts (assertMayWrite), reopen-apply.ts, tie-guards.ts (assertNotTie), match-snapshot.ts (assertReady)}`; `packages/competition-engine/src/match-score-validator.ts` (`checkGame` :41 null = finished legal game, `gamesToWin`, `validateProgressGames`); `apps/api/src/modules/public-competition/{public-competition.controller.ts, public-live-games.ts}`; `apps/api/src/modules/events/{event-dtos.ts:72, event-view.ts, event-write-data.ts}`; `packages/db/prisma/schema/{draws-and-matches.prisma (199 l.), tournament-event.prisma}`; W3 P22 / W6 30c phases in `plans/261130-0948-match-day-hardening-and-feature-program/`.

## Overview
Priority P1 · Effort ~3 d. An append-only point log per match drives the **current game** score; a finished game is written to `Game` rows through the existing save-progress path, so desk flow, confirm, amend, reopen, standings and public totals keep working unchanged. Desk can always override. Public spectators read a tiny cached live endpoint by short polling.

## Key Insights
- Writing `Game` rows (and bumping `Match.version`) per point would spam audit and raise desk conflicts every rally → only **game ends** go through save-progress (one version bump + one `match.saveProgress` audit per game). The in-progress game lives only in the log.
- Device concurrency uses a per-match **sequence** (`expectedSeq` = last seq the phone saw), not `Match.version`. Each item has a device-generated `clientKey` (uuid) → retries after a lost response are idempotent.
- Desk override: any desk `save-progress`, `un-start` or `reopen` on a POINT-mode match appends a `SET` row (current game = desk's partial game or 0–0) in the same transaction → seq advances → the phone's next send gets 409 `POINT_SEQ_CONFLICT` and resyncs to the desk's numbers. Desk always wins.
- Lock order must stay Draw → Group(s) → Match (`match-lock.ts`) because a game end writes `Game` rows; points therefore use `loadMatchLocked` with the version check skipped (`expectedVersion: null`). Cheap at ≈1 point/s/table.
- Realtime = short polling, not SSE: the public API is SSR-internal only (`x-internal-secret`), so SSE would need a Next streaming proxy holding one connection per viewer plus Redis pub/sub fan-out and proxy buffering changes. A 2 s cached endpoint costs O(1) API reads per match regardless of viewers; 2–5 s latency is fine for spectators.
- Team ties (rubbers are JSON in `TeamRubber`) are out of v1: 409 `LIVE_SCORING_UNSUPPORTED`; desk uses the rubber editor.

## Requirements
- `Event.liveScoringMode` editable via `PATCH /admin/events/:id` (`tournaments.update`); GAME = today, POINT endpoints refuse with 409 `LIVE_SCORING_OFF`.
- Item `{ clientKey: uuid, expectedSeq: int ≥0, gameNo: 1–15, action: 'POINT'|'UNDO'|'SET', side?: 1|2, score1?: 0–99, score2?: 0–99 }`; batch 1–50 items, all-or-nothing.
- Rules: POINT needs `side`; SET needs both scores, `checkGame` not `GAME_SCORE_INVALID`/`GAME_OVERRUN`; a SET that completes a game = game end. POINT after match decided → 409 `MATCH_ALREADY_DECIDED`. UNDO cancels the latest non-undone POINT/SET by this log (not a desk SET → 409 `NOTHING_TO_UNDO`); undoing the point that ended a game removes that `Game` row again (save-progress path) and resumes the game.
- First item on a SCHEDULED match auto-starts it (same as save-progress: `assertReady`, busy warnings, audit `match.start` `via:'points'`). OFFICIAL / BYE / voided → 409 `MATCH_STATE_INVALID`. Umpire scope via `assertMayWrite` (403 `MATCH_NOT_ASSIGNED`).
- Errors carry `state` (409 conflicts) so the phone resyncs without another GET.
- Public `GET /public/events/:slug/matches/:matchNo/live` → `{ matchNo, status, mode, games1, games2, games: PublicGame[], current: {gameNo, score1, score2} | null, seq, updatedAt }`; only `publicScope.match`; `null` when not found.

## Architecture
```
phone ─POST /admin/matches/:id/points {items[]}─▶ LivePointService.apply (CommittedWriteRunner, 30 s tx)
   loadMatchLocked(tx, standings, id, null) → mode/state/scope checks → idempotency (matchId, clientKey)
   for item: check expectedSeq == lastSeq, gameNo == current → insert MatchPoint(seq+1) → reduce
       game end ─▶ applyProgressGames(tx, m, finishedGames, actor, 'points')  [extracted from saveProgress, no behaviour change]
   tags: none for plain points; CACHE_TAGS['match.saveProgress'] when a game was written
desk save-progress / un-start / reopen ─(mode POINT)─▶ appendDeskSync(tx, matchId, games, actorId)  → SET row
public ─GET …/live─▶ LiveScoreQuery: saved finished games + liveGameState(log) ; client caches 2 s (04c-2)
```
Schema (`packages/db/prisma/schema/live-scoring.prisma`, new):
```prisma
enum LiveScoringMode { GAME POINT }
enum MatchPointKind { POINT UNDO SET }
// Append-only log of the umpire's taps; only undoneAt is ever updated. Finished games live in Game rows.
model MatchPoint {
  id String @id @default(uuid())
  matchId String
  match Match @relation(fields: [matchId], references: [id], onDelete: Cascade)
  seq Int               // 1.. per match, gap-free
  gameNo Int
  kind MatchPointKind
  side Int?             // POINT
  score1 Int?           // SET baseline
  score2 Int?
  targetSeq Int?        // UNDO: the row it cancels
  clientKey String      // device idempotency key; desk SET rows use 'desk:<uuid>'
  createdById String?   // admin user id, plain like Match.officialById
  createdAt DateTime @default(now())
  undoneAt DateTime?
  @@unique([matchId, seq])
  @@unique([matchId, clientKey])
  @@index([matchId, gameNo])
}
// tournament-event.prisma: Event { liveScoringMode LiveScoringMode @default(GAME) }
// draws-and-matches.prisma: Match { points MatchPoint[] }   (relation line only)
```
CHECKs: `MatchPoint_shape_check` (POINT: side IN (1,2) AND scores NULL; SET: side NULL AND score1>=0 AND score2>=0; UNDO: targetSeq NOT NULL), `MatchPoint_seq_check` (seq>=1, gameNo BETWEEN 1 AND 15).

## Related Code Files
- **Create:** `live-scoring.prisma`; migration `<ts>_add_live_point_scoring/migration.sql`; `packages/competition-engine/src/{live-point-state.ts, live-point-state.test.ts}` (+ export in `index.ts`); `packages/shared/src/{live-scoring-contract.ts, live-scoring-contract.test.ts}`; `apps/api/src/modules/live-scoring/{live-scoring.module.ts, admin-live-scoring.controller.ts, live-point.service.ts, live-point-log.ts (load/insert/undo helpers), live-desk-sync.ts (appendDeskSync), live-score.query.ts, live-point-dtos.ts, live-point-errors.ts}`; `apps/api/src/modules/match-results/match-progress-apply.ts` (extracted core); `apps/api/test/{live-point-scoring.e2e-spec.ts, live-point-desk-override.e2e-spec.ts}`; `scripts/rehearse-v4c-rollback.mjs`
- **Modify:** `packages/db/prisma/schema/{draws-and-matches.prisma (relation line), tournament-event.prisma}`; `packages/shared/src/index.ts`; `apps/api/src/app.module.ts`; `apps/api/src/modules/match-results/{match-progress.service.ts (use extracted core + desk sync), match-lock.ts (`expectedVersion: number | null`), reopen-apply.ts (desk sync), match-results.module.ts}`; `apps/api/src/modules/public-competition/public-competition.controller.ts` (+ module provider); `apps/api/src/modules/events/{event-dtos.ts, event-view.ts, event-write-data.ts}`
- **Delete:** none · **Must not touch:** admin/client apps (04c-2), stream files (04a), schedule/forecast files (04b), `TeamRubber` flow.

## Implementation Steps
1. Write F tests first (engine reducer, contract, e2e) and see them fail.
2. Schema + migration + CHECKs + rollback comment; apply on `_test`; rehearse rollback with a POINT event and log rows.
3. Engine `live-point-state.ts` (pure, no deps besides `checkGame`): `type PointLogEntry`; `liveGameState(entries, gameNo, format) → {gameNo, score1, score2, lastSeq, gameOver, winner}` — baseline = latest non-undone SET of `gameNo` (else 0–0), plus non-undone POINTs with greater seq; `applyItem(state, item, format)` for the phone's optimistic view; `decided(games, format)` via `gamesToWin`.
4. Contract `live-scoring-contract.ts`: `LIVE_SCORING_MODES`, `LivePointItem` zod schema, `LIVE_POINT_BATCH_MAX = 50`, `AdminLiveState {mode, status, version, format, games, current, lastSeq, decided, canEnter}`, `PublicLiveScore`, error codes.
5. Extract `applyProgressGames(tx, audit, m, games, actorId, via?)` from `saveProgress` (delete/create games, autoStart, version +1, audits) — `saveProgress` calls it; its e2e must stay green unchanged.
6. `match-lock.ts`: `expectedVersion: number | null` (null skips the check; all current callers pass numbers).
7. `LivePointService.apply`: per steps in Architecture; `UNDO` of a game-ending point → `applyProgressGames` with that game removed; returns `AdminLiveState`. Audit: SET → `match.point.set` (`before/after` scores); POINT/UNDO not audited (the log is the trail). Unique violation on `(matchId, clientKey)` from a racing retry → re-read and return state.
8. `appendDeskSync` called (mode POINT only) at the end of `saveProgress`, `unStart`, reopen apply: `SET` for `gameNo = finishedCount + 1` with the desk's partial game or 0–0, `createdById` = desk user.
9. Controller: `GET /admin/matches/:id/live` (`matches.read`), `POST /admin/matches/:id/points` (`matches.update`). Public route in `public-competition.controller.ts` behind the existing guard.
10. Events: DTO `liveScoringMode: z.enum(['GAME','POINT']).optional()`, view + write mapping, audit via existing `event.update`.

## Rollback SQL
```sql
DROP TABLE "MatchPoint"; DROP TYPE "MatchPointKind";
ALTER TABLE "Event" DROP COLUMN "liveScoringMode"; DROP TYPE "LiveScoringMode";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '<ts>_add_live_point_scoring';
```
Saved games stay in `Game` (written through save-progress), so no score is lost; only the in-progress game of a LIVE match is (desk re-enters it).

## Todo List
- [x] F tests red · [x] schema/rollback rehearsed · [x] engine reducer · [x] contract · [x] extract progress core (no behaviour change) · [x] lock variant · [x] point service · [x] desk sync hooks · [x] admin + public routes · [x] event field · [x] code review and fix rounds 1–2 (H1 switch lock, M1/M2, Q3, L1–L7; round 2 N1 `FOR KEY SHARE`, N2, N3, N4) · [ ] integration gate on v34/int (lint, typecheck, full API suite, competition-engine perf tests run alone if flaky)

Report: [fullstack-developer-261207-p04c-1.md](reports/fullstack-developer-261207-p04c-1.md) · [code-reviewer-261207-p04c-1.md](reports/code-reviewer-261207-p04c-1.md)

## Success Criteria (F = must fail on HEAD)
- **F** `live-point-state.test.ts`: 11–9 ends game; 10–10 → 12–10 ends; 11–10 not; SET baseline then points; undone rows ignored; best-of-5 decided after 3 games.
- **F** `live-point-scoring.e2e-spec.ts`: GAME event → 409 `LIVE_SCORING_OFF`; first point auto-starts (audit `match.start` via points); 11 points → one `Game` row, version +1 exactly once, one `match.saveProgress` audit; replaying the same batch → same state, no new rows; stale `expectedSeq` → 409 with `state`; undo across game end removes the `Game` row; umpire of another table 403; point after decided 409; tie match 409 `LIVE_SCORING_UNSUPPORTED`; public live endpoint shows `current`; confirm via existing route works on point-built games.
- **F** `live-point-desk-override.e2e-spec.ts`: desk save-progress mid-game → SET row, phone's next item 409, state shows desk score; un-start → current 1, 0–0; reopen → points resume.
- Regression unchanged: `match-results.e2e-spec.ts`, `match-concurrency.e2e-spec.ts`, umpire W6 e2e, group standings, `public-matches.e2e-spec.ts`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/db exec prisma migrate deploy && pnpm --filter @kamito/competition-engine test && pnpm --filter @kamito/shared test
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api exec vitest run test/live-point-scoring.e2e-spec.ts test/live-point-desk-override.e2e-spec.ts test/match-results.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/public-matches.e2e-spec.ts
```

## Switch
| Key | Default | Read where | Effect |
|---|---|---|---|
| `Event.liveScoringMode` | `GAME` | `LivePointService` (refuse), desk hooks (sync only when POINT), public live `mode` | GAME: no new behaviour at all (desk hooks are no-ops); POINT: umpire taps feed the log |

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Refactor of saveProgress changes behaviour | M×H | pure extraction; existing e2e unchanged; reviewer diff check |
| Lock contention on group draws (all groups locked per point) | M×M | tx < 50 ms; measure in e2e with 8 parallel tables; fallback: Match-only lock for non-game-end points (documented alternative) |
| Lost taps offline | M×M | idempotent batch replay (04c-2 queue) |
| Log growth | L×L | ~80 rows/match; cascade with match |

## Security Considerations
- Same permissions and per-match scope as score entry; idempotency keys scoped per match; public endpoint exposes only scores already public (no user ids, no clientKey). Batch size capped; zod-validated.

## Next Steps
- 04c-2: umpire phone UI, desk indicator, event-form field, public poller. 04b (V4-B) sets `finishedAt` when the deciding game is written here.

## Unresolved questions
- Q1 Auto-confirm when decided? (recommend no: umpire presses "Chốt"). Alternative: confirm in the same tx for UMPIRE role.
- Q2 Team ties in POINT mode? (recommend later; needs rubber log keyed by rubber number).

## Lead decisions (Session 2 — override defaults above where they differ)
- No auto-confirm when decided. Team ties refused in v1. Put the pure point-state reducer in packages/ (competition-engine) so a future mobile app reuses it.
See [decisions](decisions.md).

## Fix round 1 notes for 04c-2
- Switch is locked while a match is LIVE (409 `LIVE_SCORING_MODE_LOCKED`): the event form should show that message.
- Phone queue drops items once its local `decided()` is true (a point after match point rejects the whole batch).
- After a reopen the deciding tap cannot be undone from the phone; the desk trims games first. Show the live game in the desk drawer.
- GET live is 403 for an umpire on a match it may not write. Poll the public live endpoint with a ~2 s revalidate, no tags.

## Fix round 2 notes
- 04c-2: after the drift guard, `POINT_SEQ_CONFLICT` needs a SET (phone or desk), not an auto-resync loop. Keep the public live poll behind about 2 s revalidate.
- Operational: the migration was edited in place before merge; Prisma does not notice a changed checksum. Any DB that applied the old file must be re-cycled (only test DBs: p37b new checksum, p39 cycled).
