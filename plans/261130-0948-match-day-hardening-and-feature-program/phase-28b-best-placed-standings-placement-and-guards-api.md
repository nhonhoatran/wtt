# Phase 28b — API: best-placed standings, placement into the knockout, freeze guards, views (Group S)

**Status: completed** (c917632) · **Schema migration: no** (columns from P27a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-28b-best-placed-standings-placement-and-guards-api.md`
Blocked by: P27c (R; generation writes `bestPlacedCount` and BEST_PLACED slots), P28a (Q). Parallel with: P29b (file-disjoint). Never run two API e2e suites at once (shared `_test` DB): coordinate with P29b.

## Related Code Files
- **Create:** `apps/api/src/modules/groups/{best-placed-loader.ts, best-placed-sync.ts}`, `apps/api/src/modules/draws/best-placed-fill.ts`, `apps/api/test/best-placed-qualifiers.e2e-spec.ts`
- **Modify:** `apps/api/src/modules/groups/group-standings.service.ts` (recompute → sync), `apps/api/src/modules/draws/{group-qualifier.service.ts, groups-placed-guard.ts, draw-read.service.ts (groups view)}`, `apps/api/src/modules/match-results/{match-amend.service.ts, reopen-impact-loader.ts (BEST seats on a group root)}`, `apps/api/src/modules/public-competition/public-groups.query.ts`
- **Conditional (Q5 = B only):** `draws/admin-draws.controller.ts`, `draws/draw-dtos.ts`, `revalidation/route-tag-coverage.ts`, migration for `Draw.bestPlacedRanks Json?` (would move to P27a), `apps/admin/src/resources/audit-logs/audit-log-labels.ts` (P27d)
- **Delete:** none
- **Must not touch:** `match-results/{bracket-advance,match-result.service,reopen-apply}.ts`, `draws/knockout-walkover.ts` (P29b), `draws/{draw-params.service,draw-planner,draw-generation.service,draw-dtos}.ts` (unless Q5 = B), `scheduling/**`, packages, admin/client, `docs/**`.

## Context Links
- Placement today: `group-qualifier.service.ts:45-81` (fresh standings, `entryByPlace`, `fillGroupPlaces`, `deriveMatches`, sync `fill`, audit `draw.placeGroupQualifiers`); per-group freeze `groups-placed-guard.ts:8-16` (used by amend `match-amend.service.ts:64-72`, manual ranks/recompute `group-admin.service.ts:45,75`, withdrawal `group-withdrawal.service.ts:22`); reopen seats `reopen-impact-loader.ts:45-71`; standings write `group-standings.service.ts:74-97`; public groups `public-groups.query.ts:16-85`; admin groups read `draw-read.service.ts:65-68` + `groups/group-view.service.ts`.
- UI checklist W5 §(C) (card rows, "Chốt khi mọi bảng đấu xong.", refusal "Chưa xếp được hạng 3 tốt nhất: còn bảng chưa đấu xong."), §(E), Blocking 3, Q3 (same "Đi tiếp" mark).
- Contracts (copied): P28a `bestPlacedCandidate(rows, advance, withdrawnIds)`, `rankBestPlaced({ groups, slots, criteria, lotSeed }) → { rows: BestPlacedRow[] (entryId, group, totals, rank, selected, byLot), final }`, `assignBestPlaced({ positions, size, groupCodes, entries, rng, allowExchange }) → { positions, exchanges, firstRoundClashes, separationKept }`; P27a `PublicBestPlaced { place, slots, final, rows: PublicBestPlacedRow[] }` (row: rank, group, side, played, won, lost, matchPoints, gamesFor, gamesAgainst, qualified, byLot), `PositionSource.BEST_PLACED`, `sourceRef {type:'BEST_PLACED', place, index}`.

## Overview
Priority P1. Effort M–L (~2 d). One loader computes the best-placed table of a GROUP draw from stored standings; every standings recompute stores `qualified` for selected candidates once the table is final; "Đưa người đi tiếp vào nhánh chính" fills BEST_PLACED slots without first-round rematches; once seated, every group of the draw is frozen like a placed group; admin and public views show the table.

## Key Insights
- Single source of truth: `GroupStanding.qualified` is set for selected candidates by the recompute that makes the table final (all writers go through `GroupStandingsService.recompute`, which already holds `lockGroups` for the whole draw). Admin tag, public mark and ranking (`stage-reached` GROUP stage) need no overlay.
- Lot seed: `${groupDraw.randomSeed}:best-placed` (never sent to clients).
- Freeze: cross-group order means a change in any group can swap a seated best-placed player, so once any BEST slot holds an entry, `isGroupPlaced` is true for every group of the draw; amend additionally refuses a score change that alters the selected set.
- Reopen of a group match while BEST seats are filled frees all BEST seats (plus the group's own places, as today); BTC places again after the result is re-confirmed (refill uses permutation only: `allowExchange: false` because group slots already hold entries).
- Short of candidates (withdrawals left fewer eligible (N+1)-th players than slots): spare BEST slots become BYE on a first placement (sync `full` + `settlePendingWalkovers`, valid because no MAIN match can have started: every non-BYE slot was a placeholder); BYE facing BYE → 409 `BEST_PLACED_SHORT` with the counts.

## Requirements
- `best-placed-loader.ts`: `loadBestPlaced(tx, groupDrawId, override?: { groupId; rows })` → `{ place, slots, result: BestPlacedResult, groupOf: Map<entryId, code> } | null` (null when `bestPlacedCount` is 0/null). Reads groups, stored standings (+ entry status), incomplete-group counts (non-voided, non-BYE, not OFFICIAL), the sub-event rule's tiebreakers (default-rule fallback as `compute` does).
- `best-placed-sync.ts`: after `recompute` writes a group, update `qualified` on candidate rows of all groups: `selected && final` true, else false; only when `bestPlacedCount > 0`.
- Placement (`group-qualifier.service.ts` + `best-placed-fill.ts`): requires `final` else 409 `BEST_PLACED_NOT_FINAL` "Chưa xếp được {hạng 3} tốt nhất: còn bảng chưa đấu xong." (or "…còn hòa cần xếp tay" when a group tie blocks a candidate); fills free BEST slots with `assignBestPlaced` (`rng` = `createRng(randomBytes)` like `placeQualifiers`, seed in audit; `allowExchange` = no group slot of the MAIN draw holds an entry); audit `after.bestPlaced` = [{entryId, group, rank, byLot}], `exchanges`, `placementSeed`, `firstRoundClashes`; response `warnings` includes `FIRST_ROUND_REMATCH` when clashes > 0.
- Guard: `isGroupPlaced` → also true when the MAIN draw has a position with `sourceRef.type = 'BEST_PLACED'` and an entry. Message for blocked writes unchanged.
- Amend: if BEST seats are filled, compute fresh rows for the amended group, `loadBestPlaced(..., override)` and refuse with 409 `AMEND_CHANGES_PLACED_RANKS` (same code, message "Tỷ số mới làm đổi danh sách {hạng 3} tốt nhất đã vào nhánh. Dùng "Mở lại" để sửa") when the selected set differs from the seated set.
- Reopen seats (group root): add every seated BEST position (ref = stored `sourceRef`), so apply restores them to `BEST_PLACED` placeholders.
- Views: admin `GET /admin/draws/:id/groups` adds `bestPlaced: { place, slots, final, rows: [{ rank, group, entryId, played, won, lost, matchPoints, gamesFor, gamesAgainst, pointsFor, pointsAgainst, qualified, byLot }] } | null`; public `PublicGroups.bestPlaced` as contracted (rows with `side`), `null` without best-placed; not shown (rows `[]`) before every group has a candidate row (checklist §E pending rule).
- **If Q4 = B**: the loader feeds `withoutLastPlaced` totals (loads group matches with games). **If Q5 = B**: `PATCH /admin/draws/:id/best-placed-ranks` (body `{ ranks, reason, expectedVersion }`, `tournaments.update`, audit `draw.bestPlacedRanks`, tags `group.standings`) and a `bestPlacedRanks` column.
Non-functional: files < 200 lines; no new route by default.

## Architecture
Match confirm / amend / reopen / manual ranks / withdrawal → `GroupStandingsService.recompute(group)` → `syncBestPlaced(tx, drawId)` → `GroupStanding.qualified`. Admin "Đưa người đi tiếp vào nhánh chính" → `GroupQualifierService.place` → GROUP_PLACE (`fillGroupPlaces`) + BEST (`assignBestPlaced`) → `deriveMatches` → sync `fill` (or `full` + settle for spare BYEs) → tags `draw.placeQualifiers` (unchanged).

## Implementation Steps
1. Loader + sync; wire into `recompute`.
2. Placement with BEST slots, refusals, audit, spare-slot BYE path.
3. Guard, amend check, reopen seats.
4. Admin and public views.
5. E2E + regression; typecheck/lint.

## Tests (F = must fail on HEAD)
E2E `best-placed-qualifiers.e2e-spec.ts` (4 groups of 4, advance 2, best 2; plus 3 groups of 4 + 1 group of 3):
- **F** while groups play: public `bestPlaced.final = false`, rows provisional, no `qualified`; **F** last group result → `final`, two thirds `qualified: true` in admin, public and `GroupStanding`; groups of different sizes ranked per match.
- **F** place before final → 409 BEST_PLACED_NOT_FINAL (Vietnamese); after final → BEST slots hold the two thirds, no first-round match between two entries of one group, audit lists `bestPlaced` + seed.
- **F** M = 1 case where the reserved slot faces the candidate's own winner → an exchange in the audit, no rematch.
- **F** after placement: manual ranks / recompute / withdrawal in any group → 409 GROUPS_ALREADY_PLACED; amend that keeps the set → 200; amend that swaps the set → 409 AMEND_CHANGES_PLACED_RANKS.
- **F** reopen a group match (forced if a KO match was played) → all BEST seats back to placeholders; re-confirm + place again → refilled.
- **F** two withdrawals leave 1 candidate for 2 slots → spare slot becomes BYE, its opponent advances, MAIN publishes cleanly.
- Ranking: `ranking-worker-kit` recompute → a seated best third gets MAIN points, an unselected third gets GROUP points.
- Regression: `match-group-lifecycle`, `group-standings-concurrency`, `group-standings-revalidation`, `match-amend-and-progress`, `match-reopen`, `match-reopen-group-winner-through-bye`, `public-groups-entries`, `draw-post-publish`, `ranking-recompute`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/best-placed-qualifiers.e2e-spec.ts test/match-group-lifecycle.e2e-spec.ts test/group-standings-concurrency.e2e-spec.ts test/group-standings-revalidation.e2e-spec.ts test/match-amend-and-progress.e2e-spec.ts test/match-reopen.e2e-spec.ts test/match-reopen-group-winner-through-bye.e2e-spec.ts test/public-groups-entries.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/ranking-recompute.e2e-spec.ts
```
Not while P29b runs its e2e (shared `_test` DB).

## Todo List
- [ ] F tests red on HEAD · [x] loader + sync · [x] placement + refusals + spare BYE · [x] guard/amend/reopen · [x] views · [x] e2e + regression green

## Success Criteria
- With 2 best thirds configured, the table becomes final on the last group result, the right two players get "Đi tiếp", placement seats them without first-round rematches, and no later edit can silently change who qualified.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Sync adds load to every group confirm | M×L | ≤ ~100 standing rows + 1 grouped count; only when `bestPlacedCount > 0` |
| Cross-group freeze surprises BTC | M×M | Same message as today's per-group freeze; reopen remains the documented path |
| `full` sync on a published draw (spare BYE) | L×M | Only on first placement with no started MAIN match; e2e covers it |

## Security Considerations
- Same permissions (`tournaments.update` for placement); public view exposes the same totals as group tables plus `byLot`; the lot seed stays server-side.

## Next Steps
- T: P27d (admin card), P27e (public table). Docs after S: `draws-and-groups.md` (best-placed rules, freeze), `match-results.md` (amend/reopen), `public-site.md`.

## Unresolved questions
- Q4 and Q5 branches; Q3 only changes the label word ("Nhì bảng" vs "hạng n").

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
