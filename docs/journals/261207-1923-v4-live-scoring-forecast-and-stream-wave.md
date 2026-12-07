# V4 Wave: Stream Link, Schedule Forecast, Point-by-Point Live Scoring (04a, 04b, 04c-1, 04c-2)

**Date**: 2026-12-07 19:23
**Severity**: High
**Component**: VTTF plan 261204-1108 phases 04a, 04b, 04c-1, 04c-2. Integration branch `v34/int` at `ce97d7e`, on top of `main` `f8b13d7`
**Status**: Built, reviewed, fix rounds done. Integration gate and browser specs not run. Not merged to `main`

## What Happened

The V4 wave added four features. 04a adds a per-match livestream link (YouTube and Facebook embed on click, TikTok link only). 04b adds session presets, a per-match duration override, a per-table delay, a finish button and a live forecast behind `schedule.liveForecast` (off by default). 04c-1 adds the point log, engine reducer and API behind `Event.liveScoringMode` (`GAME` by default). 04c-2 adds the umpire phone page, the desk indicator and the public live score.

The schema changes are three additive migrations (`20261207130200`, `20261207130300`, `20261207130400`). Each has rollback SQL in a comment, rehearsed on a `_test` database. The rehearsal for 04c-1 and 04b ran with real rows. The 04a rehearsal could not guarantee a row existed, so its rollback proof rests on the e2e spec.

The point-scoring path was the risky one. Points do not bump `Match.version`, so the normal conflict check does not see them. The fix was a per-match sequence (`seq`), a client key per tap, and the desk writing its own rows into the same log. Most review findings came from state that two writers could change at once: the mode switch, the desk correction, and the phone reload.

## Review Results

| Phase | First review | Re-review | Biggest finding |
|---|---|---|---|
| 04a | 7.5/10 | 9/10 after fix round 1 | 500 on a normalized URL longer than the 2048 CHECK |
| 04b | 7/10 | 9/10 after fix round 1 | A session edit reset every table delay to 0, silently |
| 04c-1 | 7.5/10 | 8/10 after fix round 1 | Mode switch while LIVE corrupted the score; then the `FOR SHARE` deadlock |
| 04c-2 | 7.5/10 | NOT READY: one High left (N1) | Tap lost after reload; fixed in `f819d63` |

Fix round 2 on 04b and 04c-1 has no separate re-review report. The lead decided the 04b clamp and the 04c-1 round-2 items; each has an e2e or unit test. 04c-2's N1 fix (`f819d63`) has a node test but no re-review file.

## Bugs Found by Review

**04c-1 H1: switch mode mid-match.** Turning the event switch to `GAME` while a match was LIVE left the point log and the saved games out of step. The phone could finish game 1 at 11–3 (a `Game` row written), switch to `GAME`, let the desk clear the games, then switch back to `POINT`. The state then showed no games and 11–3 as the current game. Fix: `assertModeSwitchable` refuses the switch while a non-voided LIVE match exists (409 `LIVE_SCORING_MODE_LOCKED`).

**04c-1 M1: desk correction wiped the game in play.** The desk saved an earlier game, and the desk's save wrote a `SET` of 0–0 for the game in play, so the phone's rally count vanished. Fix: the desk sync keeps the log's in-play score when the desk did not send that game. A later review found a stale case (N2), fixed by checking the finished-game count first.

**04c-1 N1: `FOR SHARE` deadlock.** The fix for H1 read the mode with `FOR SHARE`. That conflicts with the `FOR NO KEY UPDATE` that every Event update takes. The Event PATCH locks SubEvent rows after the Event row, so two requests could wait on each other. The review reproduced it (`40P01`). Fix: `FOR KEY SHARE` for readers, and the mode check moved to the last step of the PATCH.

**04c-1 L7 and N4: stuck baseline.** With win-by-1 a `SET` of 11–11 can never end, because every later point is an overrun. A brute-force check found 1,119,755 reachable scores with no mismatch against the engine's `isPlayableScore`. Save-progress in POINT mode now refuses such a game (422 `GAME_SCORE_UNREACHABLE`).

**04b H1: session edit wiped table delays.** `replaceSessionTables` rebuilt the session's table rows, so every `delayMinutes` went back to 0 on any session edit. The delay write did not lock the session row, so a concurrent edit could also swallow it. Fix: carry the delay over for tables that stay, and lock the session row in the delay write. An e2e covers rename, removal and re-add.

**04b M1 and M2: forecast ran into the past.** A late LIVE match pushed the chain to a time already gone, and a finished match could report "may start early" at a past time. Fix: a scheduled match in a running session is never forecast before now. Only a session that is running now is clamped. An ended session keeps its published times.

**04c-2 H1: undo of a tap that was sent but not acknowledged.** The umpire tapped, the POST timed out after the server had committed, and the umpire pressed Undo. The phone removed the tap locally, and the point came back on the next sync without any message. Fix: a `sentKeys` set. Any tap that was ever sent, or restored from storage, gets an `UNDO` row. The server skips a known key and applies the `UNDO` at the right `seq`, so the result is right whether or not the first POST committed.

**04c-2 N1: tap lost after reload (fixed in `f819d63`).** On mount, the phone runs a GET and a POST of the restored queue in parallel. The GET pruned the queue while the POST was in flight. The success branch then dropped the first N items by count from a shorter queue, so a tap made during that flight was removed with no request and no notice. Fix: drop by `clientKey`, not by count. The node test now keeps a tap added during the flight.

**04c-2 M1: double count after reload.** The merge of server state and the stored queue was not idempotent on `clientKey`. The reviewer's concern was a double count, followed by real taps being rejected as a conflict. Fix: `recentKeys` in the state (the last 200 phone keys), and the fold skips any queued key the server already lists.

## Technical Details

- Migrations `20261207130200` (stream), `20261207130300` (point log, switch) and `20261207130400` (duration, finish time, table delay) are additive. Total after V4: 42.
- `20261207130300` was edited in place before merge to make `MatchPoint_shape_check` strict (a NULL `side` passed the CHECK). Prisma does not detect a changed checksum, so any test DB that applied the old file keeps the weaker CHECK. Only the `_test` DBs are affected; they were cycled.
- Route names differ from the phase spec in one place: the spec named `POINT_GAME_MISMATCH`. The code returns `POINT_SEQ_CONFLICT` for a wrong game number. The docs use the code's name.
- Poll budget: the spec said to apply the page bucket on the public route. The review found that 100 phones at 3 s would exceed that bucket, so the route got its own in-memory budget (6000 per minute per IP). This is per instance; N replicas mean N times the ceiling. Documented in `matchday-runbook` and `deployment-env-reference`.
- Compose: `PLAYER_IDENTITY_ENC_KEYS` and `PLAYER_IDENTITY_HMAC_KEY` are passed to `api` and `worker` (`48365d9`). The V3 journal listed this as a gap. It is now closed.
- `cache-tags.ts` was split to keep it under 200 lines (builders moved to `match-tag-builders.ts`, stream tags to `match-stream-tags.ts`).
- UI checks were done by hand against the checklist and sibling screens. The `ui-consistency` skill could not be called from the agents. No browser run was done by the agents.

## Known Limitations

- The integration gate on `v34/int` has not run. Browser specs have not run: admin `umpire-point-scoring`, `table-board`, `umpire-score-entry`, `phone-score-entry`; client `match-live-point-score`, `schedule`, `matchday-refresh-and-board`. Run them before merging to `main`.
- `ui-consistency:verifying` at 360×640, 390×844 and 1440 px is still to do for the umpire page and the public live block.
- 04c-2 N3 (low, open): the 422 trim picks the first SET of a batch, which can cut the wrong taps when the error came from a point that ended a game.
- 04c-2 N2 (accepted): on browsers without Web Locks, a throttled background tab can take over late. The server stays consistent through `clientKey` and `expectedSeq`; the worst case is a conflict notice.
- 04a L2 (accepted): `PUT /stream` replaces the label. A client that sends only the URL clears the label. The admin always sends both.
- 04b: the forecast does not consider a player on two tables. Sessions that cross midnight lose the forecast at 00:00 in the event timezone.
- No SMS or Zalo "your turn" message. No live points on the TV board. No live points for team ties (409 `LIVE_SCORING_UNSUPPORTED`). One stream link per match, not per table.
- No Vietnamese guide yet for umpires or the organizing committee. The docs in this repo are technical.

## Lessons

- The biggest bugs were two writers on one state: the switch against an open match, the desk against the phone's log, a reload against a queue in flight. Each new writer needs a check against every existing writer, not only the main path.
- Locks need one rule across the codebase. `FOR SHARE` looked right for the reader and deadlocked the PATCH. The fix was a weaker lock (`FOR KEY SHARE`) plus moving the check to the end.
- Drop acknowledged items by identity, never by count. Count-based removal is only safe when nothing else can change the queue during the request.
- Reviews caught more than the spec anticipated. Several spec items (the poll bucket, the error code name) changed during review. The docs now describe what the code does, not the spec.
