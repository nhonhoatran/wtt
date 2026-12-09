# Phase 29b — API: third-place match runtime (loser advance, walkovers, reopen) and end-to-end proof (Group S)

**Status: completed** (e604a0f) · **Schema migration: no** (columns from P27a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-29b-third-place-match-advance-walkover-and-reopen-api.md`
Blocked by: P27c (R; generation creates the 3P match), P29a (Q), P29c (R). Parallel with: P28b (file-disjoint). Never run two API e2e suites at once (shared `_test` DB): coordinate with P28b.

## Related Code Files
- **Create:** `apps/api/test/third-place-match.e2e-spec.ts`, `apps/api/test/support/third-place-fixtures.ts`
- **Modify:** `apps/api/src/modules/match-results/{bracket-advance.ts, match-result.service.ts, reopen-apply.ts}`, `apps/api/src/modules/draws/knockout-walkover.ts`
- **Delete:** none
- **Must not touch:** `match-results/{match-amend.service,reopen-impact-loader}.ts`, `draws/{group-qualifier.service,groups-placed-guard,draw-read.service}.ts`, `groups/**`, `public-competition/public-groups.query.ts` (P28b), `draws/{draw-params.service,draw-planner,draw-generation.service}.ts` (P27c, done), `scheduling/**`, `public-competition/public-bracket.serializer.ts` (P29c, done), packages, admin/client, `docs/**`.

## Context Links
- Winner path: `advanceWinner` (`bracket-advance.ts:19-36`, settles a pending walkover and re-marks a withdrawn winner), confirm (`match-result.service.ts:35-61`, tags from `advanced.matchNos/entryIds`), deferred walkovers (`knockout-walkover.ts:8-36`), withdrawal (`:43-71`), publish settle (`:80-88`), reopen restore (`reopen-apply.ts:63-70`).
- Research: ITTF has no clause on a walkover in a 3rd-place match; common practice: an absent player loses by walkover. Both absent: no one is awarded 3rd here (both keep the semifinal stage).
- Contracts (copied): P27a `Match.loserNextMatchId/loserNextMatchSide`, stored source `{type:'LOSER_OF', matchNo}`, `THIRD_PLACE_ROUND_CODE = '3P'` (round number = final + 1, match number = final − 1); P29a `ImpactCell.viaLoser`, loser cascade in `computeReopenImpact`, ranking: semifinal losers keep `SF` (Q2 A); P29c auto-schedule losers + `section.thirdPlace`.

## Overview
Priority P1. Effort M (~1.5 d). When a semifinal becomes OFFICIAL (score, walkover, settled walkover), its loser moves into the 3P match; an absent loser loses the 3P match by walkover; reopening a semifinal takes the loser out again. Then one e2e suite proves the whole 3P life cycle across scheduling, public pages, champions and ranking.

## Key Insights
- Mirror the winner path: `advanceLoser(tx, match, loserEntryId)` fills `loserNextMatchSide`, checks `ADVANCEMENT_CONFLICT`, re-marks a withdrawn loser (`markWalkoverForEntry`), settles a pending walkover there; returns `{ matchNos, entryIds }` merged into the confirm's tag context.
- `settleDeferredWalkover` must also move the loser of the semifinal it completes (a withdrawn semifinalist's walkover settles when the opponent arrives), and publish-time settling goes through it.
- Both semifinal losers withdrawn: when the arriving loser is withdrawn and the 3P match already carries a pending walkover won by the other (also withdrawn) side, leave it pending (do not settle) → no 3rd place recorded; both keep `SF` for ranking; the public box shows both sides with their status.
- Amend never changes the winner (`MATCH_WINNER_CHANGED`), so it never touches the 3P match.

## Requirements
```ts
// bracket-advance.ts
export async function advanceLoser(tx: Tx, match: { loserNextMatchId: string | null; loserNextMatchSide: number | null }, loserEntryId: string): Promise<AdvanceOutcome>;
// match-result.service.ts confirm: after advanceWinner (knockout only): loser = other side; outcome merged (matchNos, entryIds)
// knockout-walkover.ts settleDeferredWalkover: after completing a match, also move its loser (advanceLoser semantics, no recursion loop)
// reopen-apply.ts sourceAfterClear: cell.viaLoser → { type: 'LOSER_OF', matchNo: feeder.matchNo }
```
- Errors: reuse `ADVANCEMENT_CONFLICT` (Vietnamese "Trận #n đã có VĐV khác ở vị trí này").
- Audit: `match.confirm.after.advancedMatchNos` includes the 3P match number.
- Revalidation: tag context includes the 3P match and its entries (existing `loadMatchTagContext` arguments).
Non-functional: files < 200 lines; no new route, no migration.

## Architecture
Confirm SF → `advanceWinner` (F) + `advanceLoser` (3P) → `settleDeferredWalkover(3P)` → tags. Withdraw a semifinalist → `markWalkoverForEntry` (SF walkover now or pending) → on settle the loser goes to 3P and, being withdrawn, loses it by walkover. Reopen SF → impact cells (P29a) → `applyReopenCells` restores `LOSER_OF`.

## Implementation Steps
1. `advanceLoser` + confirm wiring; settle path; both-withdrawn rule.
2. Reopen restore.
3. Fixtures: `third-place-fixtures.ts` builds a published 8-entry KNOCKOUT with the switch on (through the admin API, as `draw-fixtures.ts` does) and plays matches via `match-flow-helpers.ts`.
4. E2E; regression; typecheck/lint.

## Tests (F = must fail on HEAD)
E2E `third-place-match.e2e-spec.ts`:
- **F** confirm SF1 → 3P side 1 holds its loser, source cleared; confirm SF2 → both sides; confirm 3P → OFFICIAL; final unaffected; public `bracket.sections[0].thirdPlace.matches[0]` shows both players, `rounds` ends with `F`; public event `champions` = final winner.
- **F** SF loser withdrawn before the 3P → 3P walkover to the other loser (settled when both are known); withdrawn semifinalist before the SF → SF walkover, then 3P walkover; both semifinal losers withdrawn → 3P stays pending, nobody 3rd.
- **F** reopen SF while 3P is scheduled → loser removed, side shows "LOSER_OF"; reopen SF after 3P OFFICIAL → 409 blocking, forced (ADMIN) reset of 3P; RESULTS_OPERATOR cannot force.
- **F** auto-schedule (P29c, real DB): proposal places 3P after both SFs and before F; apply works.
- **F** ranking via `ranking-worker-kit`: both semifinal losers get the `SF` rule points, 3P played or not; finalist `F`, winner `W`.
- **F** match sheet / results list show round code `3P` (raw) and admin match detail `roundCode: '3P'`.
- Regression: `match-results`, `match-reopen`, `match-reopen-qualifier-and-walkover`, `draw-post-publish`, `draw-withdrawn-entries`, `auto-scheduling`, `auto-schedule-apply-batch`, `public-bracket`, `ranking-recompute`, `ranking-flow`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run test/third-place-match.e2e-spec.ts test/match-results.e2e-spec.ts test/match-reopen.e2e-spec.ts test/match-reopen-qualifier-and-walkover.e2e-spec.ts test/draw-post-publish.e2e-spec.ts test/draw-withdrawn-entries.e2e-spec.ts test/auto-scheduling.e2e-spec.ts test/auto-schedule-apply-batch.e2e-spec.ts test/public-bracket.e2e-spec.ts test/ranking-recompute.e2e-spec.ts test/ranking-flow.e2e-spec.ts
```
Not while P28b runs its e2e (shared `_test` DB).

## Todo List
- [ ] F tests red on HEAD · [x] advanceLoser + confirm · [x] walkover settle + both-withdrawn · [x] reopen restore · [x] fixtures + e2e · [x] regression green

## Success Criteria
- A sub-event with "Có trận tranh hạng Ba" plays its 3P match end to end: filled from the semifinals, scheduled before the final, scored like any match, shown under the final, safe under withdrawals and reopen; ranking points unchanged for semifinal losers.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Settle loop between winner and loser paths | L×H | Loser path never recurses into settle of a match with a `nextMatchId`; 3P has none; test the cascade |
| Withdrawn edge awards 3rd to an absent player | L×M | Both-withdrawn rule + test |
| Shared `_test` DB contention with P28b | M×L | Run e2e in turns |

## Security Considerations
- No new route; same permissions (results roles enter 3P scores, ADMIN-only forced reopen unchanged).

## Next Steps
- T: P27d/P27e. Docs after S: `match-results.md` (3P, walkover, reopen), `scheduling.md`, `matchday-runbook.md` (3P before the final).

## Unresolved questions
- None for the user beyond Q2 (handled by P29a).

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W5: `reports/tester-261202-w5-regression-gate.md`. Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
