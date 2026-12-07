# UI-consistency checklist — P04b: session presets, per-match duration, finish and live forecast

Snapshot read 2026-12-07 at `eece179` (worktree `v4/04b`), done by hand from the sibling surfaces (the skill was not callable). If this file and the code disagree, the code wins.
Theme = Ant Design (admin, `theme.useToken()` spacing, Vietnamese copy) and CSS modules with px on a base of 4 (client). No dark mode.

## Admin: session form (`session-form-modal.tsx`)
- Create mode only: a `Space.Compact`-free row of three `Button size="small"` ("Sáng", "Chiều", "Tối") above the `date` field, inside a `Form.Item label="Buổi nhanh"` with `extra` "Điền sẵn tên và giờ bắt đầu." They only call `form.setFieldsValue({ name, nameEn, startTime, code? })`; nothing is saved by them. Presets come from `GET /admin/session-presets` (event settings), fallback: no row while loading or failed (the form works as today).
- `nameEn` is carried as a hidden form field so the API receives it; no visible input (the form has none today).
- [ ] Edit mode: form looks exactly as today. [ ] Field errors stay inline under the field (existing `onError` maps `errors.<field>`).

## Admin: session header menu (`session-header-menu.tsx`)
- One new `items` entry "Tạo nhanh 3 buổi…" after "Thêm buổi thi đấu", same plain-label style, opens `SessionQuickCreateModal` (same Modal props as the form: `okText`, `cancelText`, `destroyOnHidden`, width 520).
- Modal body: `DatePicker` (event range limits as the form), `Checkbox.Group` of the three presets (all ticked), table list defaults to every active table of the event venue (shown as a count + "Dùng tất cả bàn của địa điểm", no per-table picker: YAGNI, use the form to tune), then after OK a `List` of results per preset: `Tag color="green"` "Đã tạo" or `Tag color="red"` with the server message (409 `SESSION_CODE_EXISTS` text "Mã buổi X đã tồn tại"). Other presets continue after a failure.
- [ ] Menu for read-only roles unchanged (menu is already `canUpdate`-gated).

## Admin: schedule grid cell (`session-grid-cell.tsx`)
- Placed (SCHEDULED) slot: next to the existing "Bỏ xếp" `CloseOutlined` text button add a `ClockCircleOutlined` text `Button size="small"` `aria-label="Thời lượng riêng trận #N"` opening `MatchDurationModal`. Only when `canUpdate` and match is SCHEDULED (like `movable`). A match with an override shows a small `Tag` "{n} phút" in the cell footer.
- Modal: `InputNumber` 1-600 "phút" (`min`, `max`, `precision={0}`), button "Theo thể thức" clears, `Alert type="warning"` "Giờ công bố của các trận sau trên bàn sẽ đổi". Field error stays inline (`errors.minutes`), stale schedule version shows the existing conflict text.
- [ ] No permission: cell identical to today.

## Admin: table board card (`table-board-card.tsx`)
- `Line` keeps `Flex vertical gap={token.marginXS}`. When the forecast is on and the match has `forecast`: `Typography.Text` "Dự kiến HH:mm" after the title when `early || |at - scheduledAt| >= 5 min`, plus `Tag color="green"` "Có thể vào sớm" when early.
- LIVE rows get a "Kết thúc trận" `Button size="small"` (desk roles via `useCan('matches','update')`; hidden when already finished, then "Hủy kết thúc"). Errors via toast like `MatchStartButton`.
- Card extra gets `TableDelayField`: `InputNumber` 0-240 (`addonAfter` "phút", `size="small"`, width 96) labelled "Bàn trễ (phút)", saved on blur/Enter, desk roles (`matches.amend`) only; the line is hidden for others. Field error inline.
- Badge row: existing `late` tag unchanged; a delay > 0 shows `Tag color="gold"` "Trễ +N phút".
- [ ] Forecast off: no extra text, only the delay field for desk roles.

## Admin: results drawer action bar (`match-action-bar.tsx`)
- Left group (secondary tools): "Hủy bắt đầu", then "Kết thúc trận" / "Hủy kết thúc" (`Button`, `disabled={actions.busy}`), visible when `canStart && live` (matches.update). Over the 200-line limit is not an issue (83 lines); handlers come from `use-match-actions`.
- [ ] Umpire sees the button only on matches they may enter (`canEnter`).

## Client: forecast text (`match-forecast-text.tsx`)
- One component renders `null` without `forecast` or under the 5-minute threshold unless `early`. Output: `<span class="forecast">dự kiến 14:35</span>` / "có thể vào sớm"; `formatClock` in the event time zone. Muted ink (`--color-text-muted`), 12px like the existing `.table` chip, no new colour.
- Used in: `match-card.tsx` `.status` (after the time), `match-meta-row.tsx` (second value in the "time" row), `venue-board.tsx` `Row` (below the time, same line as `ahead`), account `MyMatchesSection` (through `MatchCard`).
- [ ] No `forecast` (setting off): DOM identical to today. [ ] 390 px: `.status` wraps no worse than with a long table chip.

## Copy
- Admin (vi): "Dự kiến HH:mm", "Có thể vào sớm", "Bàn trễ (phút)", "Kết thúc trận", "Hủy kết thúc", "Tạo nhanh 3 buổi", "Thời lượng riêng", "Theo thể thức".
- Client `match.forecast.*`: vi expected "dự kiến {time}", early "có thể vào sớm"; en "expected {time}", "may start early". i18n key parity test must pass.

## Searches (all must return only the listed files)
- **T1** `<SessionFormModal` -> `schedule-tab.tsx` (2 uses) only; new modal is a sibling.
- **T2** `<MatchBody` -> grid cell + board card; untouched.
- **T3** `formatMatchTime(` in `match-card.tsx`, `match-meta-row.tsx`, `venue-board.tsx` -> the three client places that also get the forecast text.
