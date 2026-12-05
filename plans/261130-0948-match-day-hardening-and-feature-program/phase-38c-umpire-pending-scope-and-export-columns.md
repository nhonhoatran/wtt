# Phase 38c — Umpire pending-match scope and umpire columns in exports (Group AE)

**Status: implemented, awaiting merge** · **Schema migration: none** · **Effort ~1 d** · **Depends on:** main 58ef9f3. File-disjoint from 38a, 38b, 38d.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-38c-umpire-pending-scope-and-export-columns.md`
Worktree `F:/wtt-wt/p38c`, branch `w8/p38c` from main.

## Context links
- Parent: [phase-38](phase-38-team-and-officials-follow-ups.md), req 8 and the "Officials" scope.
- Source: plan.md "W6 result" follow-ups (pending matches not scoped for umpires; no umpire column in exports; no umpire suggestions). [W6 planner report](reports/planner-261202-w6-detailing.md) Q2 A (an umpire works only on assigned matches) and Q5 A (umpire names stay in the admin and on printed sheets).
- Code: `apps/api/src/modules/officials/effective-umpire.ts` (`umpireMatchWhere`, `effectiveUmpires`), `matches/match-query.service.ts:103-112` (how a list is scoped for an umpire), `packages/shared/src/permissions.ts:62-72` (`matchScopeOf`).

## Current behaviour (verified)
- `GET /admin/dashboard/pending-matches` (`matches.list`) lists every open match of today's ongoing events, whatever the role. An UMPIRE sees all of them, while every other admin match list is ANDed with `umpireMatchWhere` for that role.
- Schedule and results exports (`tournaments.list`, which UMPIRE and RESULTS_OPERATOR have as `READ_ONLY`) list every match of the event and have no umpire column. `streamMatchSheet` maps one row at a time, with no per-page hook.

## Requirements (→ phase-38 numbers)
1. **(req 8, scope)** Pending matches: when `matchScopeOf(viewer.role) === 'assigned'`, AND `await umpireMatchWhere(prisma, viewer.id)` into the where clause (no `eventId`: the "today + ongoing" window already bounds it). The controller passes `requireAuthContext(req).user`, as the match-list controller does. Other roles are unchanged. The summary counts are unchanged; see Decisions.
2. **(req 8, exports)** With the switch on, schedule and results exports append one last column, "Trọng tài" (width 22): the effective umpire's name from `effectiveUmpires`, resolved once per page of 1000 rows (2 queries at most per page). The cell is empty when there is no umpire. OFFICIAL matches use the umpire frozen at confirm, which `effectiveUmpires` already handles.
3. `streamMatchSheet` gains an optional `preparePage?: (items: T[]) => Promise<void>` that runs before a page's rows are written; existing callers are unchanged.
4. Entries and registrations exports are untouched: no team or umpire data is added to unrelated exports.

## Decisions taken
- **Automatic umpire suggestions (req 8). Decision: keep current behaviour (none); owner may change later.** No rotation, own-club conflict or override policy is specified in tests or docs, so no suggestion algorithm is written.
- The pending-matches scope gets no switch. It applies the recorded W6 Q2 A read scope that every other umpire match list already follows. This is a least-privilege fix, not a new feature.
- Dashboard summary KPIs (counts per status) stay event-wide for every role. They show no match identity; scoping them is left to the owner.
- Exports stay unscoped by role (an umpire still exports the full schedule, as today). The schedule is public data, and umpire names are already on printed sheets (Q5 A).
- Column position: last, so existing column letters and any BTC spreadsheet formulas keep working.

## Switch
| Key | Default | Where read | Effect when on |
|---|---|---|---|
| `exports.umpireColumn` (`officialsSettings.exportUmpireColumn`, group `event`, label "Cột trọng tài trong file Excel lịch và kết quả", boolean editor) | `false` (today's columns) | `schedule-export.service.ts`, `results-export.service.ts` via `AppSettingsService.get` once per download | appends "Trọng tài" as the last column |

New file `packages/shared/src/officials-settings.ts`, spread into `appSettingRegistry` and exported from `index.ts`. **38c is the only AE phase that edits `app-setting-registry.ts` and `index.ts`.**

## UI pages (for the ui-consistency checklist)
- Admin `/settings`, group "Giải đấu": one new boolean row.
- Admin dashboard `/` as UMPIRE: same block, fewer rows; check that the existing empty state copy reads right for an umpire with no assigned match.
- No other page changes. The xlsx column is a file, not a page.

## Related code files
- **Modify:** `apps/api/src/modules/dashboard/{dashboard-pending-matches.service.ts,admin-dashboard.controller.ts}` · `apps/api/src/modules/exports/{match-export-support.ts,schedule-export.service.ts,results-export.service.ts}` · `packages/shared/src/{app-setting-registry.ts,index.ts}`.
- **Create:** `packages/shared/src/officials-settings.ts` (+ `.test.ts`) · `apps/api/src/modules/exports/match-export-support.test.ts` · `apps/api/test/officials-dashboard-and-export-scope.e2e-spec.ts`.
- **Must not touch:** `effective-umpire.ts` (reuse as is), `match-query.service.ts` (38d), `entries-export.service.ts` and `registrations-export.service.ts` (VTTF 02a edits the entries export), `tournament-settings.ts` and `public-site-display-settings.ts` (38d), admin and client source.

## Implementation steps
1. `ui-consistency:finding-patterns` limited to `/settings` and the dashboard pending block → short `ui-consistency-checklist-p38c.md`.
2. Write the F tests; confirm red on main.
3. Shared setting, then registry/index; rebuild shared.
4. Dashboard scope (service signature `list(query, viewer, now?)`; the existing tests' `now` injection is kept).
5. Export hook and columns.
6. Checks, then `ui-consistency:verifying`, then tester and code-reviewer.

## Tests
**F** `officials-dashboard-and-export-scope.e2e-spec.ts` (real Postgres; fixtures from `officials-assignment`/`admin-dashboard` support, read-only):
- **Pending matches:**
  - an UMPIRE with one per-match and one per-table assignment sees exactly those two today;
  - an UMPIRE with none sees `[]`, `total: 0`;
  - ADMIN, RESULTS_OPERATOR and CHIEF_REFEREE see all of them (pins today);
  - paging totals follow the scope.
- **Exports, switch off:** headers equal today's lists (pin) for ADMIN, RESULTS_OPERATOR and UMPIRE.
- **Exports, switch on:**
  - the last header is "Trọng tài";
  - a per-match umpire, a table-inherited umpire, an OFFICIAL match with a frozen umpire, and an empty cell when there is none;
- **Exports, both states:** entries and registrations headers are unchanged.

**Unit:**
- `officials-settings` default `false`, schema boolean.
- New `match-export-support.test.ts`: `preparePage` runs once per page before that page's rows, including the second page; `fetchPage` is an in-memory function, and the response stream is a `PassThrough`.

**Regression:** `admin-dashboard`, `scheduling-outputs`, `officials-assignment`, `officials-match-views`, `officials-roles`, `registration-questions-export`, `permission-coverage`; shared unit.

## Checks
```bash
cd /f/wtt && : "${PHASE_TEST_ENV:?lead sets the per-phase test env file}" && set -a && . "$PHASE_TEST_ENV" && set +a
pnpm db:print-target; case "$DATABASE_URL" in *_test) ;; *) echo "refusing: not a _test DB"; exit 1;; esac
pnpm --filter @kamito/shared build && pnpm turbo run lint typecheck --filter @kamito/shared --filter @kamito/api --filter @kamito/admin
pnpm --filter @kamito/shared test
pnpm --filter @kamito/api exec vitest run src/modules/exports/match-export-support.test.ts test/officials-dashboard-and-export-scope.e2e-spec.ts test/admin-dashboard.e2e-spec.ts test/scheduling-outputs.e2e-spec.ts test/officials-assignment.e2e-spec.ts test/officials-match-views.e2e-spec.ts test/officials-roles.e2e-spec.ts test/registration-questions-export.e2e-spec.ts test/permission-coverage.e2e-spec.ts
```

## Success criteria
- An UMPIRE's pending list equals the matches they may enter. Other roles are unchanged; the test proves both.
- With the switch off, export bytes have the same headers and columns as main. With it on, only the last column is added, and at most 2 extra queries run per 1000 rows.
- No schema change; the admin `/settings` row renders and saves.

## Risks
| Risk | L×I | Mitigation |
|---|---|---|
| `umpireMatchWhere` without `eventId` builds a long OR for an umpire of many events | L×L | the OR is bounded by the umpire's own session×table rows; pass the live event ids if a test shows growth |
| An umpire relied on seeing all matches on the dashboard | M×L | the "Bàn" board and the results list already scope the same way; note it in the release notes |
| A page hook error mid-stream truncates the file | L×M | `preparePage` runs inside the existing try, so `abortDownload` handles it |

## Rollback
Revert the branch commit. The stored AppSetting row (if saved) is ignored by old code; no schema change.

## Unresolved questions
- Should the dashboard summary counts also be scoped for umpires? Default: no (counts only).
- Should an UMPIRE's export be limited to their own matches? Default: no (today's behaviour).

## Result (2026-12-05)
- **Implemented, not merged.** Commit 2074f00 on `w8/p38c` (from ce62637), in `w8/p38-int`. Not pushed. No migration.
- **Checks:** typecheck and lint pass. Targeted API 62/62 (9 files), new e2e 10/10. Full API 1440 pass / 2 skip. Shared 344 pass. Admin 276 pass. The 3 pending-scope tests were red on main.
- **Review:** code-reviewer 9/10, no Critical/High/Medium. Low L1–L6 open. L1: dashboard empty-state copy reads wrong for an UMPIRE (needs an admin-source change). L3: release note missing (add at merge).
- **Switch:** `exports.umpireColumn` default false. Pending-match scope has no switch (least-privilege fix).
- **Not done:** `ui-consistency` checklist skipped per brief; the `/settings` row and the UMPIRE dashboard were not browser-checked.
- **Open (owner):** UMPIRE empty-state copy; summary KPIs stay event-wide and UMPIRE exports stay unscoped (defaults).
