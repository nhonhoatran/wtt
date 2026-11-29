# Phase 13 — Admin UI: online-registrations tab, dashboard card, event window field (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-13-admin-ui-online-registrations-and-window.md`
Blocked by: P02, P03. Parallel with P04–P12.

## Step 0 (mandatory, first)
**Run `ui-consistency:finding-patterns`.** The lead runs it and pastes the checklist below before hand-off.
Three regions, each counted over its own family, in apps/admin + `@kamito/ui-tokens` antd theme (`app.tsx` ConfigProvider `antdTheme`; spacing = antd default scale, base 4; no DESIGN.md) — read 2026-11-29:
(a) online-registrations tab against **event-hub tab** (`HUB_TABS` in `event-hub-page.tsx`) — from `pages/event-hub/entries-tab.tsx` + `entry-table.tsx` / `entry-columns.tsx` / `add-entry-*` (named, level 3) — 7 members of 9 candidates (removed: `online-registrations-tab.tsx` stub, `event-hub-page.tsx` dispatcher); modal lines count the 21 `<Modal` files.
(b) online-requests card against **dashboard card** (`pages/dashboard/*-card`) — from `recent-activity-card.tsx` (chosen, level 7: all 4 cards added and last changed in one commit 66cc931; nearest in kind — loads its own data, same right column) — 4 members of 6 candidates (removed: `online-requests-card.tsx` stub, `dashboard-page.tsx`).
(c) window field against **date + time wall-clock field** — `pages/event-hub/session-form-modal.tsx` (named; the only `TimePicker` in the app): **a family of one** — its lines are that page's way, not a counted convention.

- [x] (a) tab holder — `Flex vertical gap="middle"` (3 of 5 stacked tabs; draws `large`, info `token.margin`); loading `if (q.isLoading) return <Skeleton active />` (5 of 5); failure `<Result status="error" title="Không tải được …" extra={<Button onClick={refetch}>Thử lại</Button>} />` (4 of 5 except sponsors-tab); empty `<Empty description=…>` (5 of 5). Window line "Mở … – Đóng …" (no tab has one) as `Typography.Text type="secondary"` through `whenText(iso, event.timezone)` (`pages/results/match-when-text.ts`; `whenText`/`timeInZone` used in 4 files) — the recorded user decision (event timezone, 2026-11-29), never `dayjs(iso).format`.
- [x] (a) sub-event filter — the shared `SubEventPills` + `useSubEventParam` (2 of 2 hub tabs that pick by pills: entries, draws) with `renderMeta={(id) => <Tag bordered={false}>{pending}</Tag>}` as entries-tab writes it; capacity from the existing `entryCountsKey(event.id)` query; a failed counts query = `Alert type="warning" showIcon … action={<Button size="small">Thử lại</Button>}` (entries-tab).
- [x] (a) table — entry-table's way: `Flex justify="space-between" align="start" wrap gap="small"` holding `ListFilterBar` (status select, default PENDING); `Card title={`… · ${total} …`} styles={{ body: { padding: 0 } }}` around `<Table size="small" rowKey="id" scroll={tableScroll}>`; `useTable({ syncWithLocation: false, pagination: { pageSize: useListPageSize() } })`. Players stacked in `Flex vertical`: `<Link to={`/players/${id}/edit`}>{fullName}</Link>` + `Typography.Text type="secondary"` `[code, birthYear].join(' · ')` (entry-columns); flags as Tags in `Space size="small" wrap` (entry-columns' status cell). Same `filter[...]` data-provider caveat as P12: the contract writes `?status=&subEventId=`, `useTable` sends `filter[status]`.
- [x] (a) row actions — `key="actions" title="Thao tác"`, `size="small"` buttons; Duyệt / Từ chối open the modal (a note is needed, so not `ConfirmActionButton`); `drawLocked` → Duyệt `disabled` inside `<Tooltip title="Nội dung đã công bố nhánh đấu">` (Tooltip around a disabled button: 6 times in 5 files), Từ chối stays enabled.
- [x] (a) approve / reject modal — `Modal` with `destroyOnHidden` (19/21), `cancelText="Hủy"` (17/21), `okButtonProps={{ loading }}` (15/21), width 640 (11 of 13, as a named constant), `Form layout="vertical"` (14/21). Note field = `Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX}` (`@kamito/shared`; shared constant in 7 of 8 modal reason fields), no counter (7 of 8). Success `message.success` + `showWarnings(message, warningsOf(res))` (29 files); failure = `<Alert type="error" showIcon>` at the top of the body (14 of 21), text = `ApiError.message`.
- [x] (a) override retry — the add-entry mechanism (named: `use-add-entry.ts` / `add-entry-feedback.tsx`): try without `overrideReason`; on `ApiError` `ENTRY_INELIGIBLE` show `error.issues[].message` as `Typography.Text type="danger"` inside `Flex vertical gap="small" role="alert"`; offer the override only when `useCan({ resource: 'tournaments', action: 'manage' }).data?.can` (entries-tab line 23). In the modal the reason is written as the modal reason field: `TextArea rows={2}` + `help="Lý do tối thiểu 5 ký tự"`, OK `danger` and disabled until met (6 of 8 reason fields show min length this way).
- [x] (b) card — antd `Card title="…"` with each count as a `Tag` (2 of 2 cards that show counts: live-events `red` "{n} giải", pending-matches `gold` "{n} trận"), one row per count with a `Link` to the tab / `/player-claims` (links `extra` "Xem tất cả" 2 of 4; here two destinations, so in the body). Queries `useQuery({ …, refetchOnWindowFocus: true })` (3 of 3 dashboard queries) reading `total` of a `pageSize=1` call (contact-message-list's new-count way).
- [x] (b) states — loading `Skeleton active paragraph={{ rows: 1 }}` (StatCard / recent-activity write `Skeleton active paragraph`); failure: **no convention** — `Typography.Text type="secondary"` (recent-activity) vs `Result status="warning"` + "Thử lại" (pending-matches), same commit — the reference's way, level 7. Hides itself with `return null` (quick-actions-card, the 1 self-hiding card) when neither `useCan` tournaments.update nor players.update; `useCan` (15 files) rather than the dashboard's `user.permissions` prop (2 of 2 dashboard cards) because the stub takes no props and `dashboard-page.tsx` is off-limits — as asked.
- [x] (c) toggle — `Form.Item valuePropName="checked"` + `Switch` (9 files); form reached with `Form.useFormInstance()` (2 files: content-form-fields, setting-value-editors) since `<RegistrationWindowField />` gets no props; `tz = Form.useWatch('timezone', form)`.
- [x] (c) pickers — session-form's way: "Mở" and "Đóng" each `DatePicker format={DISPLAY_DATE_FORMAT}` + `TimePicker format={TIME_FORMAT} needConfirm={false}`, side by side in `Flex wrap gap={token.margin}` (event-form-sections' start/end row); serialise `date.format(DATE_ONLY_FORMAT)` (7 files) / `time.format(TIME_FORMAT)`, load with `dayjs(date)` / `dayjs(time, TIME_FORMAT)`; no `showTime` (article-publish-actions' browser-zone way, 1 file). Helper text through `Form.Item extra` (24 files): "Giờ theo múi giờ của giải: {tz}". Closes-after-opens through `rules` validator + `dependencies` (4 files; session-form's endTime way), error on the closes field; 422 `errors.registrationWindow` / `errors.closesTime` → `form.setFields` (5 of 21 modals).
- [x] not copied — from entries-tab / entry-table: import panel, toolbar exports, add/import toggles, `EntryBulkBar` + `rowSelection`, seed cell, `onRow` dimming; from session-form-modal: its local `API_DATE_FORMAT` (`DATE_ONLY_FORMAT` exists), `open` without a trigger; from recent-activity: the antd `List` renderer. Colour and spacing through the theme: `gap="small"|"middle"` or `token.margin*`, Tag colours as antd presets; no px literal.


## File ownership (this phase only)
- `apps/admin/src/pages/event-hub/`: replace stub `online-registrations-tab.tsx`; take over `online-registration-labels.ts`; create `online-registration-table.tsx`, `online-registration-approve-modal.tsx`, `use-online-registrations.ts`
- `apps/admin/src/pages/dashboard/online-requests-card.tsx` (replace stub)
- `apps/admin/src/resources/events/{event-registration-window-field.tsx (replace stub),event-form-values.ts,event-labels.ts}`
- Tests: `apps/admin/test/{online-registration-labels,registration-window-values}.test.mjs`, `apps/admin/test/browser/online-registrations.{browser.mjs,fixture.tsx,html}`
- Must not touch: `event-hub-page.tsx`, `dashboard-page.tsx`, `event-form-sections.tsx`, `app.tsx`, `write-warnings.ts`, `entries-tab.tsx` (P03 / existing owners).

## Context Links
- Override UX precedent: `apps/admin/src/pages/event-hub/{add-entry-form.tsx,add-entry-feedback.tsx,use-add-entry.ts}` (ENTRY_INELIGIBLE issues + override reason), `entries-tab.tsx` (`useCan`, entry-counts query), `hub-tab-context.ts`
- Dashboard cards: `apps/admin/src/pages/dashboard/{live-events-card,quick-actions-card}.tsx`
- Event form: `apps/admin/src/resources/events/{event-form-sections,event-form-values,event-labels}.ts(x)`
- Browser fixture precedent: `apps/admin/test/browser/player-consent.browser.mjs`

## Consumes (from Wave 0, exact)
- API (P02 contract; implemented by P07/P08), permission `tournaments.update`:
  - `GET /admin/registrations?eventId&subEventId&status=PENDING|APPROVED|REJECTED|CANCELLED&page&pageSize` → paginated `AdminRegistrationRow {id,status,createdAt,reviewedAt,note,flags:{code,playerId?}[],drawLocked,registrant:{id,email,name},registrantOwns:string[],subEvent:{id,code,name},players:{id,code,fullName,club,gender,birthYear}[],entryId}`
  - `GET /admin/events/:eventId/registration-counts` → `{subEventId, pending}[]`
  - `POST /admin/registrations/:id/approve {note?, overrideReason?}` → `{data:{registration, entry}, warnings?}`; errors `SUB_EVENT_DRAW_LOCKED`, `REGISTRATION_NOT_PENDING`, `REGISTRANT_NOT_OWNER`, `ALREADY_ENTERED`, `PLAYER_MERGED` (409), `ENTRY_INELIGIBLE` (422, `issues:[{code,message,playerId?}]`), `OVERRIDE_FORBIDDEN` (403)
  - `POST /admin/registrations/:id/reject {note?}`
  - Event routes: `POST /admin/events`, `PATCH /admin/events/:id` accept `registrationWindow: {opensDate:'YYYY-MM-DD', opensTime:'HH:mm', closesDate:'YYYY-MM-DD', closesTime:'HH:mm'} | null` — **wall clock in the event's timezone** (all four together; `null` clears; absent = unchanged; 422 `errors.registrationWindow` / `errors.closesTime` when closes ≤ opens). `GET /admin/events/:id` (and write responses) return `registrationWindow: {opensDate, opensTime, closesDate, closesTime, opensAt: ISO, closesAt: ISO} | null` (wall-clock parts already in event timezone). API converts with the schedule helper `zonedTimeToInstant` and stores UTC (P08).
  - Dashboard totals: `GET /admin/registrations?status=PENDING&pageSize=1` and `GET /admin/player-claims?status=PENDING&pageSize=1` (`total`)
- Wiring (P03): stubs `OnlineRegistrationsTab(props: HubTabContext)`, `OnlineRequestsCard()`, `RegistrationWindowField()` already rendered by hub/dashboard/form; tab shown only when `canUpdate`. Labels file (P03-created, now yours): status tones, flag labels (`GENDER`, `MIXED_PAIR`, `AGE_UNKNOWN`, `AGE_ABOVE`, `AGE_BELOW`, `CAPACITY`), note/override field labels. Warning labels incl. `ACCOUNT_NOTICE_DELAYED` and draft-draw string live in `write-warnings.ts`.

## Overview
Priority P1. Status: completed (2026-11-29). Open: the 11 unticked UI-consistency items below have no per-item evidence; covered by admin browser suite (47/47). Event hub tab "Đăng ký trực tuyến" (pending first, per-sub-event counts + capacity, flags, approve with override retry, reject), dashboard card with both pending counts, "Đăng ký trực tuyến" window field in the event form.

## Key Insights
- Approve flow mirrors add-entry: try without `overrideReason`; on 422 `ENTRY_INELIGIBLE` show `issues[].message` and an "Lý do ghi đè (nội bộ)" field (≥5) → retry. `note` (visitor-facing) is a separate field.
- `drawLocked` rows: approve disabled, tooltip "Nội dung đã công bố nhánh đấu"; reject still allowed.
- Card hides itself unless `useCan` tournaments.update or players.update; links to the tab / `/player-claims`.
- Window field — entered and displayed in **`Event.timezone`**, like the schedule (decided 2026-11-29 by user). Reuse the session form's exact approach (`apps/admin/src/pages/event-hub/session-form-modal.tsx`): the browser never converts timezones; pickers hold wall-clock values and are serialised with `values.date.format('YYYY-MM-DD')` / `values.time.format(TIME_FORMAT)` (`TIME_FORMAT`, `DISPLAY_DATE_FORMAT`, `DATE_ONLY_FORMAT` from `event-labels.ts`), loaded back with `dayjs(date)` / `dayjs(time, TIME_FORMAT)` (session form's `toTime`). Layout: toggle + "Mở" `DatePicker` + `TimePicker` and "Đóng" `DatePicker` + `TimePicker` (`needConfirm={false}` as in the session form). Helper text "Giờ theo múi giờ của giải: {tz}" where `tz = Form.useWatch('timezone', form)` (follows an unsaved timezone change in the same form). Client rule (same as API): `opensDate+opensTime < closesDate+closesTime` else field error on closes. `event-form-values.ts` maps to/from `registrationWindow` (toggle off → `null`; on → all four strings). No `DatePicker showTime` range (it would encode the browser zone).
- Anywhere an instant is displayed (tab header "Mở … – Đóng …", dashboard card): reuse `whenText(iso, event.timezone)` from `apps/admin/src/pages/results/match-when-text.ts` (built on `timeInZone` in `pages/event-hub/schedule-types.ts`) — never `dayjs(iso).format(...)`, which uses the browser zone.

## Implementation Steps
0. Apply checklist.
1. Pure helpers (flag labels/tones; window form ⇄ body conversion: `toWindowBody(values)` / `toWindowFormValues(view)` / `windowOrderError(values)`) + `node --test` units, run with `TZ=America/New_York` **and** `TZ=Asia/Ho_Chi_Minh` (same output in both = proof the browser zone never leaks): 08:00 picker value → `'08:00'`; round-trip of `{opensDate:'2026-12-01',opensTime:'08:00',…}`; toggle off → `null`; same date closes 07:59 → error.
2. Hook + table + approve modal + tab (sub-event filter with pending counts from counts endpoint and capacity from existing entry-counts query).
3. Dashboard card.
4. Window field + form values.
5. Browser fixture (390 + 1440): approve → fixture route answers 422 issues (same component-fixture pattern as `player-consent.browser.mjs`; real-API path is covered in P15) → override field → retry body has `overrideReason`; drawLocked row disabled; warning toast label; window toggle produces `null` / four-string object; with the page's browser context `timezoneId: 'America/New_York'` and form timezone `Asia/Ho_Chi_Minh`, picking 01/12/2026 08:00 sends `opensTime:'08:00'` and the helper text names `Asia/Ho_Chi_Minh`; tab header shows the fixture instant `2026-12-01T01:00:00Z` as `08:00`.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test && pnpm --filter @kamito/admin build
TZ=America/New_York node --test apps/admin/test/registration-window-values.test.mjs && TZ=Asia/Ho_Chi_Minh node --test apps/admin/test/registration-window-values.test.mjs
node --test --test-concurrency=1 apps/admin/test/browser/online-registrations.browser.mjs
```

## Todo List
- [x] Step 0 checklist applied
- [x] Helpers + units
- [x] Tab, table, approve modal
- [x] Dashboard card
- [x] Window field + values (event-timezone wall clock, session-form pattern; tests under two `TZ`s)
- [x] Browser fixture + build green

## Success Criteria
Admin checks green; P15 smoke approves a doubles registration with override against the real API.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Timezone confusion for window | L×M | Event-timezone wall clock like the schedule; no browser conversion; helper text names the zone; tests run under two `TZ`s + Playwright `timezoneId` |
| Contract drift from P07/P08 | M×M | Shared types; P15 smoke |

## Security Considerations
UI-only gating; emails shown to ADMIN only; notes rendered as text.

## Next Steps
Feeds P15, P16. Rollback: revert to stubs.

## Lead decisions 2026-11-29
- Reason/note fields written inside each modal (user decision; no new shared component). Confirmations use the shared `ConfirmActionButton`/`useConfirmAction` (not Popconfirm). Modal width: a constant in each new modal file. Date-time cells reuse `dateTime` from `resources/content/content-labels.ts`. No character counter. Label maps: the family's separate `_LABELS`/`_COLORS`/`_OPTIONS` shape (reshape P03's `{label,tone}` stubs in the file you own); P13 keeps its own colour map and does NOT import from P12's labels file.
- API facts from W1: list filters are sent by the Refine data provider as `filter[status]`/`filter[kind]` (claims) and `filter[eventId]`/`filter[subEventId]`/`filter[status]` (registrations) — use `useTable` normally. Success bodies `{data, warnings?}`; errors `{error:{code}}`. Registration pending counts: `GET /admin/events/:eventId/registration-counts` → `[{subEventId, pending}]` (sum client-side for totals). Event window validation errors come as `fields['registrationWindow.closesTime']` (wall-clock order) or `fields.registrationWindow` (post-conversion) — match on the `registrationWindow` key prefix. Event view returns `registrationWindow: {opensDate,opensTime,closesDate,closesTime,…} | null`.
