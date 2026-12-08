# UI consistency checklist, phase 04c-2 (point scoring UI and public live score)

Patterns read by hand from sibling screens: admin results drawer (`match-drawer-body`, `match-action-bar`, `match-finish-button`, `game-score-phone-rows`, `match-conflict-panel`, `use-drawer-back-guard`), board card (`table-board-card`), event form (`event-form-sections`, `event-info-tab`), print route (`app.tsx`, full-screen page outside `AdminLayout`), public match page (`match-scoreboard`, stream panel, `AutoRefresh`).

## Admin umpire page (phone, 360x640 and 390x844)
- Route outside `AdminLayout` (like the print page), inside `AuthGate` and `RequireAccess matches update`.
- Colours and spacing come from antd `theme.useToken()` (the admin has no raw hex); layout-only values (grid, vh heights) in one CSS module.
- Targets: "+1" columns at least 40 vh and never under 96 px (on screens up to 700px tall the page must fit with no vertical scroll, so columns are about 39% (250px) at 360x640 and about 150px beside the result banner; messages under that banner float over the closed columns); toolbar buttons antd `size="large"` with min-height 48 px; modal inputs 48 px.
- Copy: Vietnamese, same wording as the drawer ("Chốt kết quả", "Hoàn tác", "Hủy" / "Đồng ý"); status words reuse `MATCH_STATUS_LABELS`.
- Feedback: status line (fixed height, no layout shift) + one `role="status"` live region for the score; conflicts and drops use antd `Alert` (as `match-conflict-panel`), confirm uses `useConfirmAction`.
- Back guard: same hook as the drawer (`useDrawerBackGuard`), content text overridden.
- Every control has an accessible name; score digits `aria-hidden` (the live region speaks), focus ring left to antd.
- Score digits use tabular numbers and a fixed clamp size so 9 -> 10 does not move anything.

## Desk (1440)
- Indicator is an antd `Alert type="info" showIcon` line under the versus panel, only for POINT + LIVE with points sent.
- "Bấm điểm" is a `Link` wrapping a default-type `Button`, placed beside `MatchFinishButton` (same size on board card = `small`, drawer bar = default).
- Board card: `small` button next to "Nhập", only POINT events and `canEnter !== false`.
- Event form: `Form.Item` + `Select` in its own `Card` ("Tỷ số trực tiếp") with `extra` help text; a 409 `LIVE_SCORING_MODE_LOCKED` shows as a field error, not only a toast.

## Public match page (390 and 1440)
- Block sits between the scoreboard/meta rows and the layout grid, uses site tokens (`var(--...)`), no new fonts, one module CSS.
- Same section rhythm as `MatchStreamPanel`; heading text via dictionary (`match.live.*`), vi/en parity.
- Score element `aria-live="polite"` + `aria-atomic`, digits tabular, reserved height so the first poll does not shift the page.
- GAME-mode and non-LIVE matches render nothing and issue no request.

## Verify (lead runs browser)
- 360x640 and 390x844: one-hand reach, no horizontal scroll, buttons >= 48 px (thumb zone: toolbar at the bottom).
- 1440 drawer and board card; 390 and 1440 public page.
- Contrast: antd tokens used as is (AA); public block uses `--ink`/surface variables of the scoreboard.
