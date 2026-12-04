# P37b report: draw errors, lock order, withdrawal, placement timing

Branch w8/p37b in F:/wtt-wt/p37b (not landed). Schema migration: none.

## Changes
- Engine: `DrawParamsError(code, message, details = {})`; `DrawParamsErrorDetails {groups, advancePerGroup, bestPlacedCount}`. `layoutGroupPlaces` fills it on CANNOT_PLACE. Sentence unchanged.
- API: `placementFailureToHttp` uses `details.groups` (no regex), returns `groups` in the 422 body; `invalid()` accepts extras; `DETAIL_KEYS` + `ApiErrorBody` gain `slots`, `candidates`.
- Docs: code-standards DETAIL_KEYS list, draws-and-groups (BEST_PLACED_SHORT, CANNOT_PLACE_GROUPS).
- No shared/admin/client change (nothing reads these keys).

## Tests (new)
- engine `group-places-layout.test.ts` (typed fields; sorted groups; no shape found in a probe up to 16 groups x 4 advance x any best count that fails with named groups, so the groups-populated path is covered at API level with a constructed error).
- api `http-exception.filter.test.ts` (+2), `draw-format-rules.test.ts` (+2, 1 updated), `best-placed-fill.test.ts` (real fillBestPlaced -> toErrorBody keeps slots/candidates). Failing before the whitelist change: confirmed (2 failed with filter change stashed).
- `test/draw-placement-reopen-contention.e2e-spec.ts` (4 tests), `test/draw-placement-timing.e2e-spec.ts` (2 tests).

## Evidence
Lock order (no deadlock, code unchanged):
- Placement: SubEvent -> MAIN draw -> GROUP rows. Reopen (loadMatchLockedAcrossDraws): SubEvent -> QUALIFYING/GROUP/MAIN draws (+GROUP rows). Both begin with SubEvent FOR UPDATE, so no hold-and-wait.
- Placement holds, reopen waits (lock_timeout 700 ms): 55P03; GROUP Draw row NOWAIT probe from a 3rd session succeeds, so the waiter holds nothing. Reopen holds, placement waits: 55P03; probe fails (holder has it), as expected. Both overlaps then complete with 8 s bound after the holder commits (>=450 ms wait observed).
- Real endpoints raced (place + reopen of a group match): no 5xx, reopen 200 (match LIVE), place 200 or 409 GROUPS_NOT_FINISHED/BEST_PLACED_NOT_FINAL, no seat of an unfinished group filled; replay + place 200.
Withdrawal (current behaviour kept, no policy change): group A winner withdrawn from MAIN after placement; score-only amend 200; winner-changing amend 400 MATCH_WINNER_CHANGED; reopen of another group-A match 200; early refill 409 BEST_PLACED_NOT_FINAL with pendingGroups [A, B-or-A]; after replay refill 200; the withdrawn entry is not reseated (status WITHDRAWN, no MAIN seat), group A seats filled by remaining entries.

## Timing (96 entries, 24 groups of 4, advance 2, best 8, bracket 64; real Postgres, local)
| op | samples | ms | statements |
|---|---|---|---|
| service.place (cold, one per state) | 2 runs | 933, 665 | 502 both |
| fillBestPlaced / assignBestPlaced (5 runs each) | 2 x 5 | median 0.4, 0.2 (range 0.2-0.7) | 0 (pure) |
Statements scale with groups (~21 per group). No optimization attempted; no before/after claim. A placed bracket allows one placement per state, so n = 1 per spec run.

## Checks
- competition-engine: 35 files / 367 tests pass; tsc clean (package has no lint script).
- api: tsc clean; eslint src test clean; specs on kamito_tt_w1p37b_test: test/draw-*, group-*, match-reopen*, best-placed-*, src/modules/draws, src/common/filters = 22 files / 131 tests pass.
- Invisible-char scan: no findings (printed "scanned 11 files"). Touched files <200 lines (max 186).

## Unresolved questions
- Reopen of a group match whose group winner is withdrawn from MAIN: refill seats the next ranked entry in the winner's place. Treated as existing behaviour; confirm product intent (not changed here).
- Admin/client do not read `slots`/`candidates`/`groups`; add display only if wanted.
- Stray 'scanned N files' line from the scan script vs "prints nothing".
