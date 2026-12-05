# Code review: phase 38c (umpire pending scope + umpire export column)

Branch `w8/p38c` (worktree F:/wtt-wt/p38c), commit 2074f00 (ce62637..2074f00). 11 files, +313/-15.
Spec: phase-38c-umpire-pending-scope-and-export-columns.md (parent phase-38 req 8).

**Score: 9/10.** No Critical, no High. Ready to merge; Low items are optional follow-ups.

## Verification run
- `pnpm --filter @kamito/api typecheck`: clean.
- `vitest run src/modules/exports/match-export-support.test.ts test/officials-dashboard-and-export-scope.e2e-spec.ts` (test DB `*_test`, env per process): 2 files, 13/13 pass.
- `packages/shared` `officials-settings.test.ts`: 1/1 pass.
- Scratch probe: a real `http.ServerResponse` with the ExcelJS stream writer. After the header row commit, `res.headersSent` is already true after the queued microtasks, before any `setImmediate`. So a `preparePage` rejection always hits the `res.destroy` branch of `abortDownload`. It never reaches the JSON-after-bytes branch, so no half-written file is reported as a success.

## Focus answers

1. **Pending scope: same rule as the write and read paths.**
   - `umpireMatchWhere` gives "umpireUserId = me, or umpireUserId null, not OFFICIAL, and on one of my (session, table) pairs". `assertMayWrite` → `effectiveUmpireId` → `inheritsTable` uses the same predicate. It is neither looser nor stricter.
   - With no `eventId`, the OR covers the umpire's pairs from every event. `todayMatchWhere` still limits the rows to live events, so the result is the same as scoping per event (match-query.service.ts:106).
   - `MATCH_SCOPE` gives `assigned` only to UMPIRE. A user has exactly one role (`role: UserRoleName`), so there is no multi-role case.
   - `where` is shared by `findMany` and `count` in the same `$transaction`, so totals and pages follow the scope (e2e "pages follow the scope").
   - The summary service and endpoint are untouched; the diff only changes `listPendingMatches`.
2. **Exports.**
   - Switch off: `columns: COLUMNS` and `row` are the same as before, `preparePage` is undefined, and the COLUMNS arrays are not in the diff. Headers are pinned for ADMIN, RESULTS_OPERATOR and UMPIRE.
   - Switch on: "Trọng tài" (width 22) is the last column.
   - `umpireNameColumn` is created per download, so its closure state is not shared across requests. It makes at most 2 queries per 1000-row page through `effectiveUmpires`.
   - OFFICIAL matches use the frozen `umpireUserId` with no fallback to the table; non-OFFICIAL matches fall back to the table umpire.
   - This is the same function `match-sheets.service.ts:53` uses for printed sheets.
   - The switch is read once per download, before `streamMatchSheet`, so a settings read failure becomes a clean JSON error.
   - Entries and registrations exports are untouched (no diff, and the e2e checks both switch states).
3. **Setting.**
   - `defineAppSetting` with group `event` (the same group as `schedule.*` and `venue.*`), a boolean editor, a Vietnamese label and description, and default `false`.
   - It goes through the generic audited `PUT/DELETE /settings/:key` path (the e2e uses it).
   - Registered in `app-setting-registry.ts` and exported from `index.ts`. There is no duplicate key or property name, and `findAppSetting` resolves it.
4. **Download permissions** are unchanged (`tournaments.list`).
   - With the switch on, an UMPIRE now sees every match's umpire name in the xlsx.
   - This is **not a new disclosure**: `GET /admin/events/:id/match-sheets` (`matches.list`, which UMPIRE holds) already returns `umpireName` for every match of the event, unscoped (match-sheets.service.ts:64).
5. **Project rules.**
   - No existing code deleted.
   - The switch defaults to today's behaviour. The pending scope deliberately has no switch (a settled least-privilege decision).
   - All files are under 200 lines (largest 153: the e2e spec).
   - No migration and no secrets.
   - Must-not-touch files (`effective-umpire.ts`, `match-query.service.ts`, entries and registrations exports, `tournament-settings.ts`) are untouched.

## Critical
None.

## High
None.

## Medium
None.

## Low
- **L1: The dashboard empty state reads wrong for an umpire.** `apps/admin/.../pending-matches-table.tsx:44` says "Hôm nay chưa có trận nào. Xem danh sách giải để xếp lịch." An umpire with no assignment sees this even when the event has matches, and an UMPIRE cannot schedule. The developer flagged it; it needs an admin-source change outside 38c. Suggest a follow-up that picks the copy by `matchScopeOf(role)`.
- **L2: The summary KPIs and the pending list now disagree for UMPIRE.** The summary counts are event-wide; the list shows only the umpire's subset. This was decided and documented (spec Decisions), so it is listed only so the release note covers it.
- **L3: The release note is missing.** The spec's risk table says to note the umpire dashboard change in the release notes. There is no changelog entry in the diff. The lead or docs-manager can add it at merge.
- **L4: The OR list grows across events.** `dashboard-pending-matches.service.ts:33` calls `umpireMatchWhere` without `eventId`, so the OR holds every (session, table) pair the umpire has ever had. That is bounded and the spec accepted it (L×L). If it grows, it can be narrowed to the live event ids without touching `effective-umpire.ts`, for example by building pairs per live event.
- **L5: Test gaps.**
  - The e2e has no case for an OFFICIAL match with a null `umpireUserId` on an umpired table, which should give an empty cell. `effectiveUmpires` handles it and it is covered elsewhere (officials-match-views), so this is not blocking.
  - The ADMIN pending case uses `pageSize=100` filtered by `eventId`. It could flake if parallel files in the same DB create more than 100 open matches today. This follows the existing pattern.
- **L6:** The unit test "cuts the download when the hook fails mid-stream" forces `headersSent: true` on the fake. The probe above shows this is the only reachable branch in production, so the test is representative.

## Positive observations
- `preparePage` runs inside the existing try, after the header row, so errors go through `abortDownload`. When the client has gone, the loop exits on `res.destroyed` after at most one extra hook call.
- The `umpireNameColumn` helper keeps both services thin, and the column is reused through `UMPIRE_COLUMN`.
- The e2e covers the per-match, per-table, frozen-OFFICIAL and empty cells for three roles, and cleans up the stored switch.

## Unresolved questions
- Should the UMPIRE empty-state copy change (L1)? It needs an admin-source phase.
- Should the dashboard summary KPIs be scoped for UMPIRE? (Spec default: no.)

**Status:** DONE
**Summary:** 38c meets the spec. The pending scope uses the same rule as score entry, the export column is opt-in and appended last, and a mid-stream failure ends in a cut connection rather than a "successful" file. Typecheck and the targeted tests are green. Low items only.
