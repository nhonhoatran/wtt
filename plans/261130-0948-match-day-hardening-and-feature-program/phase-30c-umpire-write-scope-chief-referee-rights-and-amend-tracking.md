# Phase 30c — API: umpire write scope, chief-referee rights, amend tracking (Group V)

**Status: completed** (be52076) · **Schema migration: no** (columns and roles from 30a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30c-umpire-write-scope-chief-referee-rights-and-amend-tracking.md`
Blocked by: 30a (U). Parallel with: 30b (file-disjoint). API e2e on a shared `_test` DB: take turns with 30b.

## Related Code Files
- **Create:** `apps/api/src/modules/match-results/match-write-scope.ts` (+ `.test.ts`); `apps/api/test/umpire-score-entry.e2e-spec.ts`, `apps/api/test/chief-referee-rights.e2e-spec.ts`
- **Modify:** `apps/api/src/modules/match-results/{admin-match-results.controller.ts, match-result.service.ts, match-progress.service.ts, match-amend.service.ts, match-reopen.service.ts, reopen-apply.ts, match-result-errors.ts}`; `apps/api/src/modules/event-players/admin-event-players.controller.ts`
- **Delete:** none
- **Must not touch:** `match-results/{match-write-runner,match-lock,bracket-advance,reopen-impact-loader}.ts`, `matches/**`, `sessions/**`, `scheduling/**`, `officials/**` (30a/30b), `packages/**`, `test/support/officials-fixtures.ts` (read-only), admin/client, `docs/**`.

## Context Links
- Writes today get no actor except confirm (`admin-match-results.controller.ts:22-69`); confirm stamps `officialById` (`match-result.service.ts:49-52`); amend writes no actor (`match-amend.service.ts:47`); reopen clears `officialAt/officialById` (`match-reopen.service.ts:82`) and later matches through `reopen-apply.ts:21`; forced reopen hard-codes ADMIN (`match-reopen.service.ts:77`).
- Check-in is `matches.update` (`admin-event-players.controller.ts:31-36`) — an UMPIRE would get it through the matrix.
- W8 item "officialBy should reflect the amender after an amend (P22 M4)" → solved by `amendedAt/amendedById` (Q6 A), not by rewriting `officialById` (null = system walkover sentinel, `match-reopen.service.ts:41`).
- Contracts copied from 30a: `matchScopeOf(role)` (UMPIRE 'assigned'), `resultTypesFor(role)` (UMPIRE NORMAL/RETIRED), `canForceReopen(role)` (ADMIN), `effectiveUmpireId(client, row)` (not OFFICIAL → match's own ?? table's for the session), CHIEF_REFEREE grants `matches.reopen` + `matches.amend`.

## Overview
Priority P1. Effort ~1 d. The API refuses what an umpire may not do, lets a chief referee reopen (not force), freezes the umpire on the result, and records who last amended.

## Key Insights
- Scope check runs inside the locked write (after `loadMatchLocked`), reading the current assignment: a reassignment between "open drawer" and "save" yields 403 and the drawer keeps the typed draft (P11 storage).
- Desk roles (ADMIN, RESULTS_OPERATOR, CHIEF_REFEREE) keep full scope: an umpire can always be bypassed by the desk (Q2 A).
- Freeze: confirm writes `umpireUserId = m.umpireUserId ?? effectiveUmpireId(tx, m)`, so later table changes never rewrite history. System walkovers (settle paths) do not freeze (no umpire).
- Amend stamps `amendedAt/amendedById`; reopen and reset-by-reopen clear them (a new result starts clean).

## Requirements
```ts
// match-write-scope.ts
export interface MatchActor { id: string; role: UserRoleName }
export async function assertMayWrite(tx: Tx, m: MatchDetailRow, actor: MatchActor): Promise<void>; // 'assigned' and effective umpire ≠ actor → matchNotAssigned()
export function assertResultTypeAllowed(role: UserRoleName, resultType: EnteredResultType): void; // → resultTypeNotAllowed()
// match-result-errors.ts
matchNotAssigned = () => ForbiddenException({ code: 'MATCH_NOT_ASSIGNED', message: 'Trận này không được phân cho bạn' })
resultTypeNotAllowed = () => ForbiddenException({ code: 'RESULT_TYPE_NOT_ALLOWED', message: 'Xử thắng và truất quyền do tổng trọng tài hoặc bàn điều hành quyết định' })
checkInNotAllowed = () => ForbiddenException({ code: 'CHECK_IN_NOT_ALLOWED', message: 'Trọng tài không điểm danh được. Liên hệ bàn điều hành' })
```
- Controller passes `requireAuthContext(req).user` (`{id, role}`) to start, un-start, save-progress, confirm, amend, reopen.
- start / unStart / saveProgress / confirm: `assertMayWrite` after the lock; confirm also `assertResultTypeAllowed`.
- confirm data: `+ umpireUserId: frozen`.
- amend data: `+ amendedAt: now, amendedById: actor.id`; audit unchanged (actor from context).
- reopen: `if (forced && !canForceReopen(actor.role)) throw forceReopenAdminOnly()`; reopened row and `reopen-apply.ts` reset data `+ amendedAt: null, amendedById: null` and `umpireUserId: null` (lead decision after review: reopen always clears the frozen umpire so the match follows its table again; the desk re-sets a per-match override with the 30b PUT). As built: RETIRED by an umpire needs a LIVE match with points (RETIRED_NEEDS_PLAY); confirm freezes only NORMAL and RETIRED.
- check-in POST: `matchScopeOf(role) === 'assigned'` → `checkInNotAllowed()` (GET routes unchanged).
Non-functional: files < 200 lines; no route, no migration; error texts in Vietnamese.

## Architecture
```
controller(actor) ─► runner.run ─► loadMatchLocked ─► assertMayWrite(actor) ─► [confirm: assertResultTypeAllowed] ─► write (+freeze / +amended*) ─► audit
```

## Implementation Steps
1. Errors + `match-write-scope.ts` (+ unit test of `assertResultTypeAllowed`).
2. Controller signatures; wire services; freeze; amend stamps; reopen clears + `canForceReopen`.
3. Check-in refusal.
4. E2E (fixtures `officials-fixtures.ts`); regression; typecheck/lint.

## Tests (F = must fail on HEAD)
`umpire-score-entry.e2e-spec.ts`:
- **F** UMPIRE on an own match (table umpire): start, save-progress (incl. auto-start), un-start, confirm NORMAL and RETIRED → 200; `officialById` = umpire; `umpireUserId` frozen.
- **F** UMPIRE on another umpire's match, on an unassigned match, and after a reassignment mid-match → 403 `MATCH_NOT_ASSIGNED`; nothing written (version unchanged).
- **F** UMPIRE per-match override (set via Prisma) wins over the table umpire both ways.
- **F** UMPIRE confirm WALKOVER / DISQUALIFIED → 403 `RESULT_TYPE_NOT_ALLOWED`; amend / reopen → 403 `FORBIDDEN` (matrix); check-in POST → 403 `CHECK_IN_NOT_ALLOWED`.
- **F** after confirm, changing the table umpire leaves the OFFICIAL match's `umpireUserId` as it was.
- **F** RESULTS_OPERATOR still writes any match (no scope).
`chief-referee-rights.e2e-spec.ts`:
- **F** CHIEF_REFEREE amends → `amendedAt/amendedById` set, `officialById` unchanged; reopen (step-up) of a non-blocking match → 200 and `amended*` cleared; reopen with blocking + `force` → 403 `FORCE_REOPEN_ADMIN_ONLY`; ADMIN force still works and clears `amended*` on reset matches.
- **F** RESULTS_OPERATOR reopen → 403 (unchanged); amend stamps `amendedById` = operator.
- Regression: `match-results`, `match-amend-and-progress`, `match-progress-auto-start`, `match-concurrency`, `match-reopen`, `match-reopen-qualifier-and-walkover`, `third-place-match`, `admin-event-players`, `match-busy-warnings`, `committed-write-runner`, `permission-coverage` (read-only here).

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/match-results/match-write-scope.test.ts test/umpire-score-entry.e2e-spec.ts test/chief-referee-rights.e2e-spec.ts test/match-results.e2e-spec.ts test/match-amend-and-progress.e2e-spec.ts test/match-progress-auto-start.e2e-spec.ts test/match-concurrency.e2e-spec.ts test/match-reopen.e2e-spec.ts test/match-reopen-qualifier-and-walkover.e2e-spec.ts test/third-place-match.e2e-spec.ts test/admin-event-players.e2e-spec.ts test/match-busy-warnings.e2e-spec.ts test/committed-write-runner.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```
Not while 30b runs its e2e on the same DB.

## Todo List
- [ ] F tests red on HEAD · [x] scope helper + errors · [x] controller actor wiring · [x] freeze + amend stamps + reopen clears · [x] force via `canForceReopen` · [x] check-in refusal · [x] regression green

## Success Criteria
- An umpire can run only their own matches (normal result or retirement); the desk keeps every right; a chief referee amends and reopens without forcing; the drawer can say who amended; a finished match keeps the umpire it was played with.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Umpire loses typed scores on a 403 after reassignment | M×M | Draft storage keeps them (P11); 30e shows the 403 via the problem alert |
| Missed write path (settle walkover, auto-schedule) bypasses scope | L×M | Those are desk/system paths, not umpire routes; route list in e2e |
| Freeze query inside the locked tx adds latency | L×L | One indexed lookup |

## Security Considerations
- Scope is enforced server-side on every umpire write; result types limited for the umpire; forced reopen stays ADMIN with step-up; CHIEF_REFEREE reopen keeps step-up (`@RequireStepUp`).

## Next Steps
- W: 30e (drawer uses `canEnter`, `resultTypesFor`, `canForceReopen`, amended line). Docs after V: `match-results.md` (umpire rules, chief referee, amended line), `auth-and-rbac.md`.

## Unresolved questions
- Q2 = B (umpire may also give walkovers/disqualify): `resultTypesFor('UMPIRE')` returns all four (30a), drop the RESULT_TYPE test here.
- Q3 = C (chief referee without reopen): 30a removes `reopen` from CHIEF_REFEREE; the reopen tests here become 403 checks.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
