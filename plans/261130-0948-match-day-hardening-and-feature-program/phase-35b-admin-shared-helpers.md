# Phase 35b — Admin shared helpers (Group AB)

**Status: pending** · **Schema migration: no** · **Depends on:** 35a establishes the custom-screen mutation pattern.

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
