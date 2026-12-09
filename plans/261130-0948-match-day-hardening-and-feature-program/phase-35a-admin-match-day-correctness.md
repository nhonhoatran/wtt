# Phase 35a — Admin match-day correctness (Group AB)

**Status: landed on main `c4c5106` + `c0801c8`; W8 gate GREEN `2646eaa`** · **Schema migration: no** · **Depends on:** W6 complete; W7 P33b landed before shared admin regression runs.

Cook: `/ck:cook --auto F:/wtt/plans/261130-0948-match-day-hardening-and-feature-program/phase-35a-admin-match-day-correctness.md`

## Scope and code ownership

Correct the operator-facing states called out by W8: auto-schedule error mapping, session-grid polling, list-filter pagination, payment refusal copy, the remaining match-day custom mutations, and the F14 migration boundary. Keep this phase focused on behavior and tests; shared UI abstractions belong to 35b.

- **Modify:** `apps/admin/src/pages/scheduling/auto-schedule-modal.tsx` and adjacent error helpers/tests; `apps/admin/src/pages/event-hub/` session-grid/query hooks and tests; `apps/admin/src/components/list-filter-bar.tsx`; payment tooltip/copy and API error copy; match-day custom screens selected for `useApiMutation` after a call-site inventory.
- **Tests:** `apps/admin/test/**` corresponding to auto-schedule, list filters, schedule/session refresh, entry/payment, and results mutations.
- **Must not touch:** `CommittedWriteRunner` or API write services (36a–36c); any privacy-retention policy; W7 optional product features.

## Requirements

1. Distinguish `AUTO_SCHEDULE_STALE` from `CONCURRENT_UPDATE_RETRY`: stale previews are discarded and require a new preview; retry conflicts retain an actionable retry state without claiming the preview is stale. Preserve existing generic handling for unrelated 409s.
2. The session grid's 15-second refresh must recompute busy/conflict status while retaining user selection and unsaved operator intent. Document which selection is local UI state and which data is server-derived.
3. A filter change on page ≥2 resets the list to page 1 centrally. Add a regression using the real Refine `ListFilterBar` path, not a helper-only assertion.
4. Use one consistent term for the `PAYMENT_NOT_CONFIRMED` refusal across API error and admin tooltip.
5. Convert the remaining F14 hand-rolled mutations incrementally on match-day surfaces to `useApiMutation`; preserve optimistic/serial behavior, permission checks, invalidations, request timeouts, and warning display. Do not mechanically convert flows with distinct multi-step semantics.

## Validation

- Admin `typecheck`, `lint`, unit tests, and browser specs for results, scheduling, filters, and entry/payment.
- Test stale preview and concurrent retry as distinct API error codes; verify all unrelated conflict messages remain unchanged.
- Browser case changes filter from page 2 and sees page 1 results.
- Browser case refreshes a session grid after another match changes while the operator's selection remains intact.
- Check each migrated mutation's invalidation keys and warning display against the previous behavior.

## Risks and decisions

- Repeated polling can overwrite local state if controlled inputs are reinitialized. Keep refresh-derived rows separate from the user's current selection and test the actual race.
- Do not broaden this to all 152 `apiFetch` sites. Each migration must reduce duplicate behavior without changing business flow.
- Admin API writes from W7 remain regular `Match`/rubber mutations; no new UI around optional W7 features.

## Exit criteria

Focused and package checks pass; filter changes cannot leave the operator on an empty old page; stale and concurrent errors are distinguishable; migrated flows retain their prior success, warning, and failure semantics.

## Implementation notes

Status: implemented on branch `w8/p35a`.

1. **Error codes.** `auto-schedule-errors.ts` maps apply failures: `AUTO_SCHEDULE_STALE` discards the preview and refreshes; `CONCURRENT_UPDATE_RETRY` keeps the preview, shows a warning-styled retry notice (no stale wording, no refresh); other 409s keep the old discard-and-refresh handling; other errors only show their message. Apply now uses `useApiMutation` (re-login; the apply call has no step-up).
2. **Session grid.** The 15 s refresh no longer pauses while a match is picked. Local UI state: the pick (`picked`) and `busy`. Server-derived: rows, slots, versions, conflicts. `reconcilePick` (schedule-pick.ts) swaps the pick for the fresh copy of the same match, so conflicts recompute and the next move sends the version on screen; a pick whose match is no longer SCHEDULED is dropped with a message. The unscheduled panel is not polled; the server's version check still guards its picks.
3. **Page reset.** `ListFilterBar` takes a required `setCurrentPage` and calls it on every filter change and on clear; all list screens pass it (the event list's lifecycle tabs too). The inbox's own workaround was removed.
4. **Wording.** `PAYMENT_NOT_CONFIRMED` says "Chưa xác nhận đã nhận tiền" in the API and the tooltip (matches the "Đã nhận tiền" button).
5. **Mutations.** Converted: schedule slot PATCH (`use-schedule-board`), auto-schedule apply. Others left; see the report.
