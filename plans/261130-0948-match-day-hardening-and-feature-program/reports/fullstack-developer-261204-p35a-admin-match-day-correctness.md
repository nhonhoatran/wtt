# P35a report: admin match-day correctness

Branch w8/p35a.

## Mutation inventory (match-day surfaces)
Already on useApiMutation: results start/umpire/actions/tie, player check-in, registration payment actions.

Converted:
- `use-schedule-board.ts` slot PATCH (move, swap, unschedule). Keeps success text, API warnings, conflict warning, invalidations (schedule, sessions, matches). On failure it still reloads and drops the pick; `busy` covers the reload. Toast order: API warnings now come before the conflict warning. Request timeout unchanged (default).
- `auto-schedule-modal.tsx` apply. Failure mapped from `problem` in an effect through `describeApplyFailure`.

Left, with reason:
- `schedule-actions` public refresh: the hook would also show the shared warning label "Đã lưu...", which the file's own comment says is wrong for a refresh.
- `table-umpire-modal`, `session-form-modal`, `entry-seed-cell`: inline field errors / SEED_TAKEN need the error synchronously; no browser harness yet for the first two.
- `entry-table` setStatus, `entry-bulk-bar` send, `player-in-event-drawer` withdraw, session delete, event publish/cancel: they run inside ConfirmActionButton / useConfirmAction, which relies on the call throwing; `run` never throws.
- `use-add-entry`, `add-team-entry-form`, `use-online-registrations` decision: refusal feedback is part of the flow (override with reason).
- Draw, group and team-roster calls: distinct multi-step flows (W5/W7).
- A hook `onError` option (suggested in the P24b review) would unlock the field-error and confirm cases; left for 35b.

## Tests added
- unit: auto-schedule-errors (4), schedule-pick (6).
- browser: auto-schedule +4 (retry, unrelated 409, both widths), session-grid-refresh (4), payment inbox +1 (clear filters from page 2; the existing page-2 test now goes through ListFilterBar's own reset).
- session-grid-refresh fails on the old code (verified).

## Open questions
- Should the unscheduled panel poll too?
- Umpire modal and session form conversion waits for a hook `onError`.
