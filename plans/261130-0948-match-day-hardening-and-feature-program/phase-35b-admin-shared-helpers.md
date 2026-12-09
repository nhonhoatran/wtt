# Phase 35b — Admin shared helpers (Group AB)

**Status: landed on main `3ef3f2b`; W8 gate GREEN; API LIKE-escaping requirement 5 remains deferred** · **Schema migration: no** · **Depends on:** 35a establishes the custom-screen mutation pattern.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-35b-admin-shared-helpers.md`

## Scope and files

Continue the incremental F14 cleanup and deliver F16–F19 only where duplication still exists at implementation time.

- **Modify:** `apps/admin/src/providers/data-provider.ts`; custom list query builders; status-label/color maps and repeated error/loading views; audit-reason fields/forms; duplicate timezone/date helpers in admin and client; `packages/shared/src/` only for a stable, app-neutral formatting helper.
- **Name-search hardening:** shared API query helper(s) for literal `%` and `_` matching, applied only to endpoints that promise substring search; preserve normalized-person-name behavior.
- **Create only if reused:** small `StatusTag`, `LoadError`, `useStoredChoice`, `AuditReasonField`/`useAuditReason`, `adminListUrl`, and date/time helpers in their owning layers. Keep each component/helper narrow and avoid exporting implementation-only objects.
- **Tests:** provider URL contract, status/error component rendering, stored-choice validation, reason min/max/server errors, DST and locale/date formatting tests.
- **Must not touch:** API mutation semantics (35a), database retention/storage (38), result math (37a).

## Requirements

1. Replace hand-built list query strings with a single encoder matching the existing data provider's pagination, sorting, `filter[]`, and search contract. Keep ordering stable and URL encoding correct for reserved characters.
2. Consolidate repeated status metadata only when labels/colors are identical in meaning. Preserve per-screen accessibility names and loading/error retry behavior.
3. Consolidate audit-reason validation only if callers can pass their existing min/max and server error shape. Server remains authoritative.
4. Consolidate timezone-aware clock/date formatting in `@kamito/shared` only for identical semantics; preserve locale, timezone, invalid-date handling, and weekday capitalization. Remove only proven duplicates.
5. Escape SQL `LIKE`/`ILIKE` metacharacters in user-supplied substring search (`%`, `_`, and escape character) at the shared query boundary. Confirm ORM behavior before adding escaping; do not alter search for literal values in fields where wildcards are an intentional operator.
6. Track the remaining F14 custom mutation call sites from the audit; migrate those with equivalent success/failure/invalidation semantics and record any intentionally excluded flows with reason. Do not force Refine CRUD resources through custom hooks or merge separate cache-key domains.

## Validation

- Admin typecheck, lint, unit, and browser regressions for representative list/status/audit forms.
- Shared helper tests for UTC boundary, DST boundary, locale, and malformed input; client/admin call sites must render the same strings as before.
- Search tests prove `%` and `_` match as literals in the intended substring endpoints, with ordinary diacritic-normalized person-name search unchanged.
- Inspect URL output for arrays, diacritics, `%`, `_`, and existing server filter syntax.
- `git diff --check`; source files stay under 200 lines.

## Risks

- A centralized helper can silently change formatting or query semantics. Capture existing outputs in tests before migrating call sites.
- Avoid mass rewrites. Migrate repeated call sites only when the shared abstraction visibly removes branching or copy/paste.

## Exit criteria

No migrated call site has a behavior gap; public contracts and locale output stay stable; helpers have direct regression coverage.

## Implementation notes

**Extracted (admin, `apps/admin/src`)**
- `api/admin-list-url.ts` (`adminListQuery`/`adminListUrl`): one encoder for page, pageSize, sort, `filter[key]`, `q`, extra params. Fixed order, URLSearchParams escaping, arrays join with commas, blank values skipped. `providers/list-query.ts` feeds Refine's pagination/sorters/filters through it (the data provider's `getList` URL is unchanged except `q` now follows the filters). 11 hand-built query strings migrated (results list, slot order, unscheduled panel, session grid, venue tables, replacement entries, registration code lookup, ranking snapshot and rules, content/results event pickers).
- `components/load-error.tsx`: page-level `Result` or inline `Alert` (error/warning) with the "Thử lại" button; 26 call sites in 20 files migrated, copy and alert types kept. Dashboard cards (status="warning" Result / plain text), event-hub-page, entries-import-panel, auth-gate and the Select-level alert in auto-schedule keep their own markup (different placement or extra actions).
- `components/status-tag.tsx`: label + colour maps to one tag; 25 sites. Unknown status now shows the raw value instead of blank.
- `components/stored-choice.ts` (`readStoredChoice`, `writeStoredChoice`, `useStoredChoice`): safe localStorage with validation; used by results status filter, table filter, event picker and the article category memory.
- `components/audit-reason-field.tsx`: reason box (min hint, max length, server error) for amend scores, reopen, draw entry action, manual tie-break, ranking point delete. A whitespace-only reason now shows the "tối thiểu" hint in the draw and tie-break dialogs too (it already did in the others); submit gating is unchanged. Excluded: add-entry override, online registration approve, payment/merge/import/claim reasons (no min/max, or different layout such as Form-bound fields).
- Dates: `todayInZone` is `todayInTimezone` from `@kamito/shared`; client `localDay` and the dashboard `matchTimeText` delegate to the same code. Client formatters with locale-specific options stay (different semantics).
- `useApiMutation` gained `onError(problem, values)`; table-umpire-modal, session-form-modal and entry-seed-cell migrated (field errors, SEED_TAKEN, fallback texts kept).

**Left, with reason**
- API LIKE escaping (requirement 5): not applied. This phase was told not to edit API services (parallel work on them). Prisma `contains` does not escape `%`/`_` (the repo already notes it in `public-event-list-filter.ts`). Proposed: `likeLiteral(text)` = replace `\`, `%`, `_` with a backslash-prefixed form, in `common/crud`, applied in `buildListWhere` and to the non-normalized `contains` in entries, matches, player-claims, pairs, players, ranking-points, ranking-snapshots, users and the admin content controller (also after `normalizePersonName(q)`, which keeps `%` and `_`). Needs a DB-backed check of `\%` through Prisma.
- Confirm flows (ConfirmActionButton, useConfirmAction) rely on the call throwing; public-refresh keeps its own label (the hook would say "Đã lưu").
- Catalog `listUrl` (isActive default semantics) kept: its default-filter rule differs.
- http-client error detail keys: no caller needed groups/slots/candidates, untouched.

**Tests**: `admin-list-url`, `data-provider-list-query`, `stored-choice`, `schedule-time-in-zone` (node), shared `todayInTimezone` UTC/DST/malformed (vitest), browser `shared-ui-parts` (LoadError, StatusTag, AuditReasonField).
