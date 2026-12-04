# P35b report: admin shared helpers and list cleanup

Branch w8/p35b (on w8/p35a).

## Extracted / migrated
- `adminListUrl`/`adminListQuery` (api/admin-list-url.ts) + `providers/list-query.ts`: provider and 11 hand-built list URLs now share one encoder. Fixed order page, pageSize, sort, filters, q, extra. Only visible change: provider `q` follows the filters.
- `LoadError` (Result or inline Alert, retry): 26 uses in 20 files, copy and alert type kept.
- `StatusTag`: 25 uses; unknown status shows the raw value instead of blank.
- `stored-choice` (read/write/useStoredChoice): results status filter, table filter, event picker, article category (the last two had no or partial try/catch).
- `AuditReasonField` + `auditReasonReady`: amend scores, reopen, draw entry action, manual tie-break, ranking point delete. Whitespace-only text now shows the "tối thiểu" hint in the draw and tie-break dialogs (others already did).
- Dates: admin `todayInZone` = shared `todayInTimezone`; client `localDay` and dashboard `matchTimeText` delegate. Shared tests added for UTC, DST and malformed input.
- `useApiMutation.onError`; migrated table-umpire-modal, session-form-modal, entry-seed-cell (field errors, SEED_TAKEN, fallback copy kept). The team-entries fixture needed `StepUpProvider` (as in the app).

## Not done, with reason
- API LIKE escaping (requirement 5): not applied. The brief says not to touch API services, and edits to API sources were refused in this session. Prisma `contains` does not escape `%`/`_`. Needed: `likeLiteral` (escape `\`, `%`, `_`) in `common/crud`, used in `buildListWhere` and the non-normalized `contains` in entries, matches, player-claims, pairs, players, ranking-points, ranking-snapshots, users, admin-content; also wrap `normalizePersonName(q)` (it keeps `%`/`_`). Public search (`public-event-list-filter`, normalized public names) intentionally keeps pattern semantics unless the lead decides otherwise. Needs a DB-backed check.
- Confirm flows (ConfirmActionButton/useConfirmAction), public-refresh button, add-entry/registration decisions, draw/group/roster flows: unchanged (rely on throw, or label/override semantics).
- Catalog `listUrl`, dashboard result/text errors, event-hub-page, entries-import-panel, auth-gate: own markup/semantics.
- http-client error keys: no caller needed more.

## Checks
- admin typecheck clean, lint clean, unit 273/273 (new: admin-list-url 6, data-provider-list-query 4, stored-choice 4, schedule-time-in-zone 4).
- shared vitest todayInTimezone 6/6 (3 new).
- Browser: 37 specs; all pass (team-entries after fixture fix; new shared-ui-parts 3/3).
- Client typecheck clean; vitest 372 pass, 3 files fail only for missing REDIS_URL (env).
- Invisible-char scan clean (79 files), `git diff --check` clean, touched files under 200 lines.

## Unresolved questions
- Apply the API escaping in a follow-up after p36b lands? Should public admin-less searches keep wildcard semantics?
- Keep the provider's `q` after filters (current) or restore in-place order? Server ignores order.
