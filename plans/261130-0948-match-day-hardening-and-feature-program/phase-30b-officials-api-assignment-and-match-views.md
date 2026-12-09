# Phase 30b — API: officials lookup, umpire assignment, umpire on match/session/sheet views (Group V)

**Status: completed** (9e64590) · **Schema migration: no** (columns from 30a)

Cook: `/ck:cook --parallel f:\wtt\plans\261130-0948-match-day-hardening-and-feature-program\phase-30b-officials-api-assignment-and-match-views.md`
Blocked by: 30a (U). Parallel with: 30c (file-disjoint). API e2e on a shared `_test` DB: take turns with 30c.

## Related Code Files
- **Create:** `apps/api/src/modules/officials/{officials.module.ts, admin-officials.controller.ts, officials.service.ts, umpire-assignment.service.ts}`; `apps/api/src/modules/matches/match-people.ts` (+ `.test.ts` for the pure part); `apps/api/src/modules/sessions/replace-session-tables.ts`; `apps/api/test/officials-assignment.e2e-spec.ts`
- **Modify:** `apps/api/src/app.module.ts` (register `OfficialsModule`); `apps/api/src/modules/matches/{admin-matches.controller.ts, match-query.service.ts, match-result-view.ts}`; `apps/api/src/modules/sessions/{sessions.service.ts, session-view.ts}`; `apps/api/src/modules/scheduling/{scheduling.service.ts, match-sheets.service.ts}`; `apps/api/test/permission-coverage.e2e-spec.ts`
- **Delete:** none
- **Must not touch:** `match-results/**`, `event-players/**`, `officials/{effective-umpire,match-viewer}.ts` (30a, read-only), `packages/**`, `test/support/officials-fixtures.ts` (30a, read-only), admin/client, `docs/**`.

## Context Links
- Checklist W6 Blocking 1 (per-row `canEnter`), 2 (umpire on payloads), 3 (lookup for a non-ADMIN assigner), 5 (`nextOnTable` must only see the umpire's matches — it calls the list with `filter[tableId]`, admin `match-slot-order.ts`).
- Detail resolves `officialBy` with a second query (`match-query.service.ts:102-106`); `scheduling.service.ts:64` calls `toMatchDetail(row)` → `officialBy` always null (W8 item P22 M10, fixed here).
- Session tables are deleted and re-created on every table edit (`sessions.service.ts:114-117`) → would wipe assignments; file is 193 lines → extract.
- Sheets already load `EventSessionTable` (`match-sheets.service.ts:37`).
- Contracts copied from 30a: `MatchUmpireView {id,name,source:'MATCH'|'TABLE'}`, `OfficialOption {id,name,role}`, `setUmpireBody {userId: string|null}`, `effectiveUmpires(client, rows)`, `umpireMatchWhere(client, userId)`, `currentViewer()`, `canEnterMatch(role, viewerId, umpireId)`, `matchScopeOf(role)`; permission resource `officials` (RESULTS_OPERATOR list/read; CHIEF_REFEREE list/read/update; ADMIN all).

## Overview
Priority P1. Effort ~1.5 d. Read side of W6 plus the two assignment writes: who can be picked, who umpires a table in a session, who umpires one match, and every admin payload that shows it.

## Key Insights
- Effective umpire (30a): not OFFICIAL → match's own ?? table's for the session; OFFICIAL → match's own only. Assignments never bump `Match.version` (no conflict with an umpire's score save) and touch no public tag (umpires are not public, Q5 A).
- `canEnter` comes from the request context viewer (`currentViewer()`), so list, detail, write responses (MatchWriteRunner → `detail`) and scheduling responses all agree without new parameters. No viewer → false.
- UMPIRE lists are scoped server-side (`umpireMatchWhere`), which also fixes `nextOnTable` (Blocking 5).

## Requirements
Routes (all under `/api/v1/admin`, audited, Vietnamese errors):
| Method | Path | Permission | Behaviour |
|---|---|---|---|
| GET | `/officials` | `officials.list` | Active users `{id,name,role}`, order UMPIRE, CHIEF_REFEREE, RESULTS_OPERATOR, ADMIN, then name; no email; cap 500 |
| PUT | `/events/:eventId/sessions/:sessionId/tables/:tableId/umpire` | `officials.update` | Body `setUmpireBody`. 404 session/table not in event/session; 422 `OFFICIAL_INACTIVE` (unknown or locked user); 409 `UMPIRE_ALREADY_AT_TABLE` "{name} đang làm trọng tài {bàn} trong buổi này" (P2002 mapped). Audit `session.umpire.set` `{tableId, before, after}`. Returns the session view |
| PUT | `/matches/:id/umpire` | `officials.update` | Body `setUmpireBody` (null = back to the table's umpire). 409 `MATCH_STATE_INVALID` "Trận đã chốt kết quả, không đổi trọng tài" when OFFICIAL (conditional `updateMany where status ≠ OFFICIAL`); same 422 for inactive user. No version bump. Audit `match.umpire.set`. Returns `{ data: detail }` |
- Session view: `tables[].umpire: {id,name} | null` (`SESSION_INCLUDE` selects `umpire {id,name}`).
- `replace-session-tables.ts`: `replaceSessionTables(tx, sessionId, tableIds)` keeps `umpireUserId` of tables that stay; used by `sessions.service` update (:114-117).
- Match list items: `umpire: MatchUmpireView | null`, `canEnter: boolean`; list filter `filter[umpireId]` (full-scope roles; uses `umpireMatchWhere`); UMPIRE callers always get `AND umpireMatchWhere(me)` (the controller passes `requireAuthContext(req).user`).
- Match detail (`MatchQueryService.detail`, scheduling response): + `umpire`, `canEnter`, `amendedAt`, `amendedBy: {name}|null`; `officialBy` unchanged. `match-people.ts` = `resolveMatchPeople(client, rows)` (one user query for officialBy+amendedBy, `effectiveUmpires` for umpires) shared by list, detail and `scheduling.service.ts:64` (M10).
- Sheets: `umpireName: string | null` per sheet.
Non-functional: files < 200 lines; list adds ≤ 2 queries.

## Architecture
```
GET list ──► match-query (base where + umpire scope/filter) ──► rows ──► match-people (umpires, canEnter) ──► items
PUT table umpire ──► lock session (lockScheduleScope {sessionIds}) ──► update EventSessionTable ──► audit ──► session view
PUT match umpire ──► conditional update Match ──► audit ──► detail
```

## Implementation Steps
1. `replace-session-tables.ts` + sessions view; keep `sessions.service.ts` < 200.
2. Officials module: lookup + two writes (+ error mapping), register in `app.module.ts`.
3. `match-people.ts`; wire list/detail/scheduling; umpire scope + `filter[umpireId]`.
4. Sheets field; permission-coverage rows for `/officials` routes.
5. E2E; regression; typecheck/lint.

## Tests (F = must fail on HEAD)
E2E `officials-assignment.e2e-spec.ts` (fixtures from `officials-fixtures.ts`):
- **F** lookup: CHIEF_REFEREE and RESULTS_OPERATOR get active users without emails; UMPIRE 403; locked users absent.
- **F** table assignment: ADMIN and CHIEF_REFEREE set/clear; RESULTS_OPERATOR 403; same umpire on a second table of the session → 409 with the table name; locked user → 422; audit row written; session list shows `tables[].umpire`.
- **F** editing a session's tables keeps the umpire of tables that stay, drops it for removed ones.
- **F** match override: set → list/detail `umpire.source = 'MATCH'`; null → back to TABLE; on OFFICIAL → 409; `version` unchanged.
- **F** moving a SCHEDULED match to another table (PATCH schedule) → `umpire` follows the new table; OFFICIAL match keeps its stored umpire after the table umpire changes.
- **F** UMPIRE list: only own matches (table + override), incl. with `filter[tableId]` (nextOnTable path); `canEnter` true on own, false on others' detail; RESULTS_OPERATOR `canEnter` true everywhere; `filter[umpireId]` for the desk.
- **F** schedule PATCH response carries `officialBy` for an OFFICIAL match (M10) and `amendedBy` after an amend (amend route exists; amendedBy filled once 30c lands — assert the field exists and is null here).
- **F** sheets: `umpireName` for assigned tables, null otherwise.
- Regression: `scheduling.e2e-spec.ts`, `scheduling-outputs.e2e-spec.ts`, `session-lifecycle.e2e-spec.ts`, `admin-match-list-order.e2e-spec.ts`, `admin-match-official-by.e2e-spec.ts`, `auto-scheduling.e2e-spec.ts`, `auto-schedule-apply-batch.e2e-spec.ts`, `permission-coverage.e2e-spec.ts`, `match-results.e2e-spec.ts`.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target
case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/api typecheck && pnpm --filter @kamito/api lint
pnpm --filter @kamito/api exec vitest run src/modules/matches/match-people.test.ts test/officials-assignment.e2e-spec.ts test/scheduling.e2e-spec.ts test/scheduling-outputs.e2e-spec.ts test/session-lifecycle.e2e-spec.ts test/admin-match-list-order.e2e-spec.ts test/admin-match-official-by.e2e-spec.ts test/auto-scheduling.e2e-spec.ts test/auto-schedule-apply-batch.e2e-spec.ts test/permission-coverage.e2e-spec.ts test/match-results.e2e-spec.ts
```
Not while 30c runs its e2e on the same DB.

## Todo List
- [ ] F tests red on HEAD · [x] session tables keep umpires · [x] officials module · [x] match people + scope + filter · [x] scheduling M10 · [x] sheets · [x] regression green

## Success Criteria
- A chief referee or admin assigns one umpire per table per session and, when needed, another umpire to one match; every admin payload shows who umpires and whether the caller may enter it; an umpire's list holds only their matches.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| List gets slower (extra lookups) on 500-match sessions | L×M | ≤ 2 batched queries; reuse `admin-match-list-order` timing |
| Session table edit drops assignments | M×M | `replaceSessionTables` + F test |
| OR-of-pairs where clause grows | L×L | An umpire holds a handful of tables per event |

## Security Considerations
- Lookup omits emails; assignment needs `officials.update` (ADMIN, CHIEF_REFEREE). UMPIRE list scope is enforced in the query, not in the UI. No public payload changes.

## Next Steps
- W: 30d/30e consume these fields. Docs after V: `auth-and-rbac.md` (roles, matrix, routes), `scheduling.md` (assignment, sheets), `match-results.md` (umpire, canEnter).

## Unresolved questions
- Q4 = B (stored per match, bulk per table): replace the table route by `PUT /events/:eventId/sessions/:sessionId/tables/:tableId/umpire` writing `Match.umpireUserId` on open matches and returning `{count}`; drop `EventSessionTable.umpireUserId` reads.
- Q5 = C: add `umpire: {name}|null` to the public match detail and tag the match on assignment changes (`CACHE_TAGS`), owner this phase.

## PM sync — 2026-12-09

PM backfill: implementation is on main; mapped to completed phase commit in plan.md and W6 GREEN result in `plan.md` (2026-12-03). Only checklist items with code/gate evidence are checked. Historical F-red claims without explicit retained proof, full UI-checklist sign-off and coverage-specific requirements remain open. Tests in these historical gates are not represented as a new run on today's changes.
