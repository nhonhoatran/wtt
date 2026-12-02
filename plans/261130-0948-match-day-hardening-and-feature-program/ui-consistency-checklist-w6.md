# UI-consistency checklist — W6 officials: umpire and chief-referee roles with match assignment (P30)

Snapshot read 2026-12-02 at `dc4ce15` (finding-patterns, joining this plan's process). No W6 phase file existed yet; the planner is detailing P30 in parallel, so sections are named by surface. Lines that rest on a scope the planner may change are marked **[scope]**. If this file and the code disagree, the code wins: work the line out again.
Bounds + themes: as W5, not re-counted. Admin = `apps/admin` + `@kamito/ui-tokens`, `@kamito/shared`; theme `buildAntdTheme()`, values through `theme.useToken()` and antd preset colour names. Client = `apps/client`; theme `@kamito/ui-tokens` tokens.css + global.css; spacing base 4; sizes are px literals in CSS modules. No `DESIGN.md`, no dark mode.
Levels follow the decisions order: 1 as asked · 3 the page named · 4 shared piece/theme · 6 majority · 7 the reference this phase chose. W1–W5 counts are cited as `W1 S#` / `W3 T#` / `W5 V#`, not re-counted. Searches `[O#]` are listed at the end. Each search found the reference's own use first.
**References chosen (level 7, nobody named one):** officials accounts → the staff users resource (`resources/users/*`, the only page that manages people with a role); assigning → the score drawer, the "Bàn" board card and the results filters (the match-day surfaces that already act on one match / one table / the list); public → `MatchMetaRow` and `EventQuickInfo` (the two `<dl>` fact rows that already hide what has no data). Each is a family of one at its position, so lines are that page's own way unless a count is given.

## Blocking (gaps outside UI — owners named; the UI lines below still stand)
1. **Per-match permission has no UI mechanism.** The admin hides actions by **role only**: `accessControlProvider` calls `can(user.role, resource, action)` and sets `hideIfUnauthorized: true` (providers/access-control-provider.ts:17-25); every button reads `useCan({ resource, action })` (55 uses in 31 files [O3]). "An umpire may enter **his own** matches" and "a chief referee may amend **in his event**" cannot be expressed there. The API must send the answer per row: e.g. `MatchListItem`/`MatchDetail.canEnter` (or `umpire.isMe`) and, if the chief referee is per event, `canAmend`/`canReopen` on the detail. Without them the UI shows buttons the API then refuses. Owner: P30 API + `apps/admin/src/pages/results/match-types.ts`.
2. **No umpire on any payload.** `MatchListItem`, `MatchDetail` (match-types.ts), `ScheduleMatch` (event-hub/schedule-types.ts), `PublicMatchDetail` and `PublicEventDetail` (packages/shared) carry no official. No public contract carries any staff name today (0 in `packages/shared/src/public-*.ts` [O10]). P30 adds `umpire: { id, name } | null` to the admin three and, if Q3 shows it, `umpire: { name } | null` / `chiefReferee: { name } | null` to the public two — name only.
3. **No lookup an assigner can read.** The only source of staff accounts is `/admin/users`, gated by `users.list`, ADMIN-only (packages/shared/src/permissions.ts:40-48). If a chief referee (not ADMIN) assigns umpires, P30 needs a lookup (active accounts of the umpire role, id + name) under the permission that assigns. ADMIN-only assignment works with `/admin/users?filter[role]=…&filter[isActive]=true`.
4. **Roles vs per-event assignment is the planner's call.** Data, not instruction: permissions.ts:18 says "later phases add resources here, not new roles". Adding `UMPIRE` / `CHIEF_REFEREE` to `USER_ROLES` goes against that comment; per-event assignment of existing accounts goes with it but needs blocking 1. Lines below hold for both; the role-only lines are marked [scope].
5. Not blocking, P30's own: `homeKind` lands only the literal `RESULTS_OPERATOR` on score entry (layout/menu-groups.ts:157-159); an umpire role must land there too. `nextOnTable` auto-opens the next match on the same table after a confirm (results-workspace.tsx:66-76); for an umpire it must return only his matches, or the drawer opens someone else's.

## (A) Officials accounts — admin /users, P30 [scope: roles]
Against the users resource (user-list 73 lines, user-create 56, user-edit 33, user-labels 21; level 7). "Invite" here is the existing flow: create the account, show the temporary password once (`TempPasswordModal`); there is no e-mail invite for staff. Read 2026-12-02.
- [ ] role labels: two entries in `ROLE_LABELS` (menu-groups.ts:149-152), short nouns like "Quản trị" / "Nhập kết quả": "Trọng tài" and "Tổng trọng tài" (Q3). The `Record<UserRoleName, string>` type makes every missing label a compile error; the header (admin-header.tsx:51), the role filter and both selects (`ROLE_OPTIONS`, user-labels.ts:16) then need no edit. Level 4.
- [ ] role tag colour: a `ROLE_COLORS: Record<UserRoleName, string>` beside `ROLE_LABELS`, read by user-list.tsx:45 instead of `role === 'ADMIN' ? 'red' : 'blue'`. 10 `*_COLORS: Record<…>` maps in 7 files against this 1 ternary [O6]; majority, level 6. Preset names only (ADMIN red, RESULTS_OPERATOR blue kept; Q3 for the new two). Do not reuse gold/orange: they mean warning/waiting (gold 10, orange 6 [O6]).
- [ ] role help: the create form's `extra` today describes one role only ("Nhập kết quả: chỉ nhập, chốt và sửa tỷ số; xem giải và vận động viên.", user-create.tsx:43). Make it the chosen role's sentence from a `ROLE_DESCRIPTIONS` map in user-labels.ts, read with `Form.useWatch('role')` (14 files use `useWatch`, W5 V7). Each sentence written like that one: role, colon, what it may do. Edit keeps its own two `extra` texts (user-edit.tsx:25).
- [ ] default role on create stays `RESULTS_OPERATOR` (user-create.tsx:29) unless Q3 says otherwise.
- [ ] not copied: no officials page of its own, no per-event officials tab (Q2), no e-mail invite.

## (B) Chief referee per event — admin event form, P30 [scope: per-event field, Q2]
Against `EventFormSections` (129 lines), which is both the create page and the hub "Thông tin" tab (event-info-tab.tsx:47; level 3). Read 2026-12-02.
- [ ] field: `Form.Item name="chiefRefereeId" label="Tổng trọng tài" extra="Không bắt buộc."` with `<Select allowClear placeholder="Chọn tổng trọng tài" …>`, written like the event's one optional entity pick "Địa điểm" (event-form-sections.tsx:104-106; level 3). Placed in "Thông tin chung" after "Hạng giải" (:65).
- [ ] options: the shared `useCatalogSelect` (10 files [O5]; level 4) over the lookup of blocking 3. It has no filter argument today (resources/events/use-catalog-options.ts:87-128): extending it with `filters` is Q1. Label = the account's name only, no e-mail.
- [ ] save, refusal and field errors: nothing new — the tab's `toFieldErrors` + `message.error` (event-info-tab.tsx:18-33).
- [ ] the hub's "Thông tin" tab is disabled for those without `tournaments.update` (`<Form disabled={!canUpdate}>`, :41): the field follows.

## (C) Umpire of one match — admin score drawer, P30
Against match-drawer-body.tsx (182 lines) and match-drawer-header.tsx (the drawer every match-day surface opens; level 7). Read 2026-12-02.
- [ ] shown: the header's info line gets "· Trọng tài {name}" after table and time, through `matchInfoLine` (results/match-when-text.ts:19-25), joined with " · " like its parts. "Chưa phân trọng tài" is **not** printed (the line omits what is unknown, e.g. no table → only time). Level 3.
- [ ] changed (those who assign, Q2): one row under the header, `Select` with `aria-label="Trọng tài"`, `allowClear`, `placeholder="Chưa phân trọng tài"`, options as (B). A change saves at once with `message.success('Đã phân trọng tài')` / `message.error(error.message)` — the drawer's write style (use-match-actions + `App.useApp().message`). Written in its own file (Q1); the drawer body would pass 200 lines.
- [ ] hidden, not disabled, for those who may not assign: role-denied **buttons** are hidden (the provider's `hideIfUnauthorized` plus `canX && …` at the call site [O3]); a permission disables only whole forms or score inputs (`disabled={!can…}` in 5 files: event-info-tab, unscheduled-panel, venue-tables-section, the drawer's inputs and confirm). Level 4.
- [ ] locked once OFFICIAL [Q3 default]: the select becomes the header text only, as the score inputs give way to `MatchOfficialResult` (match-drawer-body.tsx:149-155).
- [ ] warnings (umpire already on another table at that time): API `warnings` shown with `showWarnings(message, warningsOf(result))` (sponsors-tab.tsx:71, session-form-modal.tsx; level 4). No new badge.

## (D) Assign by table and session — admin "Bàn" board, P30 [scope: Q2]
Against table-board-card.tsx (66 lines) + table-board-tab.tsx (the per-table, per-session board HQ already works from; level 7). Read 2026-12-02.
- [ ] shown: one secondary line at the top of the card body, before the badges: "Trọng tài: {name}" when the session's open matches on that table share one umpire, "Nhiều trọng tài" when they differ, "Chưa phân trọng tài" when none. `Typography.Text type="secondary"`, as the card's other status lines (:46-59).
- [ ] action: `Button size="small"` "Phân trọng tài" in the card's `extra`, only for those who assign. `Card extra` holds the card's own action or note in 5 of 5 uses [O9]; level 6.
- [ ] dialog: written like session-form-modal (the hub's form modal; level 3): `Modal open title="Phân trọng tài · {table} · {session}" okText="Phân" cancelText="Hủy" confirmLoading destroyOnHidden`, `Form layout="vertical"`, one select as (C), one secondary line "Áp dụng cho {n} trận chưa chốt của bàn này trong buổi." Matches already OFFICIAL are left out (Q3). `okText` set in 16 modals, `destroyOnHidden` 5 [O8].
- [ ] result: `message.success('Đã phân trọng tài cho {n} trận')`, written like the bulk bar's "Đã cập nhật {n} đăng ký" (entry-bulk-bar.tsx:22), then the board refetches. Refusal: `message.error(error.message)`.
- [ ] not done here: no row selection on the results list (one selection table exists, entries [O9]), no umpire inside `MatchBody` (shared with the schedule grid cell; Q3).

## (E) Results list — the umpire's "my matches" and the filter, admin, P30
Against results-entry-page.tsx + results-filters.tsx + results-workspace.tsx (P22 made them phone-ready; level 3). Read 2026-12-02.
- [ ] umpire [Q2 default]: the same /results page, the list returned by the API filtered to his matches (blocking 1). Title stays "Nhập tỷ số" (results-entry-page.tsx:20). Empty: the table's `locale.emptyText` (results-workspace.tsx:89) becomes "Chưa có trận nào được phân cho bạn" for him; empty texts start "Chưa có …" in 15 of 16 [O7].
- [ ] phone: unchanged mechanism — one summary column at `xs` (results-match-columns.tsx:15-16), filters in the bottom sheet chip (results-filters-phone.tsx), `Grid.useBreakpoint()` (W3 T10).
- [ ] admin/operator filter: one more `Select` in `ResultsFilters` — `aria-label="Trọng tài" allowClear placeholder="Tất cả trọng tài"`, width from a named constant, `full` on phones; written like the sub-event/session/table selects (3 of 4 there have `allowClear` + "Tất cả …", results-filters.tsx:23-42; level 6). It counts in the phone chip's `active` number (:48). Hidden for the umpire.
- [ ] list column: no "Trọng tài" column on wide screens [Q3 default]; the drawer header shows it (C).

## (F) What the umpire can and cannot do — admin drawer, P30
Against match-drawer-body.tsx + match-action-bar.tsx (level 3).
- [ ] what the role may never do (amend, reopen, un-start if denied): **hidden**, through `useCan` (match-drawer-body.tsx:40-43, 152-153; match-action-bar.tsx:27-28). Level 4, as (C). Nothing to say "you may not".
- [ ] a match he may not enter (another umpire's, reached by link or navigation): read-only, the drawer's own way for a match that cannot be entered — `canEnter` false (inputs disabled, start hidden, confirm disabled) plus one `Alert type="info" showIcon` at the top, as "Trận chưa đủ hai bên nên chưa nhập được tỷ số" (:146): "Trận này do {name} làm trọng tài; bạn chỉ xem được." Level 3. `canEnter` needs blocking 1.
- [ ] a state that blocks a permitted action keeps the drawer's visible reason text under the button (`REASON_ID`, match-action-bar.tsx:22,62,72-76; level 3). Elsewhere the admin writes a disabled button's reason in a `Tooltip` (7 sites in 6 files [O4]); the drawer is the exception and stays so.
- [ ] a page he may not open at all: the shared `RequireAccess` 403 `Result` "Bạn không có quyền vào màn này" (components/require-access.tsx; 38 routes). Level 4.
- [ ] API 403 on a write: shown by the drawer's problem alert path as today (`actions.problem`), no new text.

## (G) Match sheets print — admin, P30 [scope]
- [ ] when an umpire is assigned, the sheet's signature line reads "Trọng tài: {name}" above "Chữ ký trọng tài: ____" (match-sheets-print-page.tsx:95), in the sheet's `.sheetNote` style; nothing when none (Q3). The sheet is HTML, not antd (phase-07 checklist).

## (H) Audit log labels — admin, P30
- [ ] new action codes get Vietnamese labels in `AUDIT_ACTION_LABELS` (resources/audit-logs/audit-log-labels.ts:8-59), verb + noun like their neighbours: e.g. `match.umpire.assign` "Phân trọng tài trận", `match.umpire.bulkAssign` "Phân trọng tài theo bàn", `event.chiefReferee.set` "Đổi tổng trọng tài". Unknown codes show raw (:7), so a missing label is visible, not broken. Entity stays `Match` / `Event` (:61-69); a new entity gets a label there. Level 3.

## (I) Public match page and event facts — client, P30 [scope: Q3 public]
Against `MatchMetaRow` (components/matches/match-meta-row.tsx) and `EventQuickInfo` (components/events/event-quick-info.tsx) — both `<dl>` rows that drop facts with no value (level 3). Read 2026-12-02.
- [ ] match page: one more item `{ label: t.match.umpire, value: m.umpire?.name ?? null }` after "Ca thi đấu"/"Giờ thi đấu", before "Thời lượng", in the `items` array that is filtered by value (:21-27). No new CSS: `.item dt/dd` apply.
- [ ] event page: one more `<div><dt>{q.chiefReferee}</dt><dd>{name}</dd></div>` after "Địa điểm", rendered only when set — as the venue fact (:24-32).
- [ ] name only: no link, no account id, no photo. Players get links; staff have no public page.
- [ ] copy: `match.umpire` and `event.quickInfo.chiefReferee` in vi.json and en.json. Nothing hard-coded.
- [ ] not shown elsewhere [Q3 default]: no umpire on match cards, schedule tables, bracket cells or the venue TV board.
- [ ] docs: public-site.md:164 ("Ban tổ chức, Tổng trọng tài, trọng tài trận — Ẩn — Chưa có dữ liệu (Q6)") changes with this; the Figma-era Q6 note said not to derive it from `officialById` — this is the new assignment, not that field.

## Searches (apps/admin/src or apps/client/src as stated)
- **O1** (repo, no node_modules) `[Tt]rọng tài|[Uu]mpire|[Rr]eferee` → admin UI 1 (print signature line); tests "Trọng tài B" as a user name (4 files); docs/plans: "Tổng trọng tài" 5 (public-site.md:164, Figma Q6 and its phase/research notes), "trọng tài trưởng" 1 (development-roadmap.md:164), "Trọng tài" for the match official 4; API, shared, db, client i18n 0.
- **O2** (admin) `RESULTS_OPERATOR|ROLE_LABELS|roleLabel` → `ROLE_LABELS` defined menu-groups.ts:149, read in 3 files (admin-header, user-labels, user-list); `RESULTS_OPERATOR` literal in menu-groups.ts:151,158 and user-create.tsx:29.
- **O3** (admin) `useCan\(|<CanAccess|\bcan\(` → 55 in 31 files; provider `hideIfUnauthorized: true`; `RequireAccess` 38 routes in app.tsx; `disabled={!can` 5 files.
- **O4** (admin) disabled button inside `<Tooltip title={…}>` → 7 sites in 6 files (draw-action-bar ×2, draw-seeds-step, event-hub-actions, online-registration-columns, ranking-board-actions, snapshot-preview-page); visible reason + `aria-describedby` on a button → 1 (match-action-bar).
- **O5** (admin) `filterOption={false}` 5 files; `showSearch` 19 in 15 files; `optionFilterProp="label"` 2; `useCatalogSelect(` 10 files; `PlayerLookupSelect` (players only).
- **O6** (admin) `_COLORS: Record<` → 10 maps in 7 files; role ternary 1 (user-list.tsx:45); `Tag color="…"` gold 10, blue 8, green 7, orange 6, red 3, warning 2, processing 1; `'purple'` 3 (qualifying stage ×2, NEW_PROFILE claim); `cyan`/`geekblue` 0.
- **O7** (admin) `<Empty description="` → 16, of which "Chưa có …" 15.
- **O8** (admin) `<Modal\b` 25 files; `okText=` 16, `destroyOnHidden` 5, `confirmLoading` 4, `width=` 5.
- **O9** (admin) `rowSelection` 1 file (entry-table + EntryBulkBar); `<Card[^>]*extra=` 5 (failed-jobs, recent-activity, best-placed, entries-import, sub-events).
- **O10** (shared) `officialBy|actor|staff|user|umpire|referee` over `public-*.ts` → account/auth only; no staff name in any public contract. Client `<dl` 9 files; meta row and quick info drop empty facts.
- **O11** (admin) audit-log-labels.ts: 59 action labels (dotted code → verb + noun), 7 entity labels.

## Questions for the lead
**Wait on a person**
- **Q1 (new components and extractions, one answer; a no = written inside the page the way the project writes it now)**
  - admin `pages/results/match-umpire-field.tsx` (C): show/change the match's umpire in the drawer. No = written inside match-drawer-body.tsx (182 → about 215 lines, over the 200 limit).
  - admin `pages/event-hub/table-umpire-modal.tsx` (D): assign one umpire to a table's open matches of a session. No = written inside table-board-card.tsx (66 → about 140).
  - admin: extend the shared `useCatalogSelect` (resources/events/use-catalog-options.ts, 10 files) with an optional `filters` argument, used by (B), (C), (D) for "active accounts of the umpire role". Additive; the 10 callers are unchanged. No = each picker writes its own `useQuery` (3 copies).
  - client: none (one item each in two existing `<dl>` rows).
- **Q2 (placement the request leaves open; default in brackets)**
  - Managing officials: [the /users page with the new roles; no per-event officials tab] / a hub tab "Trọng tài" listing the event's officials (written like the sponsors tab).
  - Chief referee: [a per-event field "Tổng trọng tài" in the event form, "Thông tin chung"] / the role alone, acting on every event.
  - Assigning one match: [the score drawer, under the header] / a menu on the schedule grid cell.
  - Bulk: [per table and session, from the "Bàn" board card] / a session-toolbar dialog listing every table / row selection on the results list.
  - Umpire's own list: [the existing /results page, filtered by the API] / a separate "Trận của tôi" page.
  - Who assigns: [ADMIN only (works with `/admin/users`)] / also the event's chief referee (needs blocking 3's lookup).
- **Q3 (what the request does not show; default in brackets)**
  - Labels: ["Trọng tài" / "Tổng trọng tài"] / "Trọng tài trưởng" (1 use in the roadmap against 5 for "Tổng trọng tài" [O1]).
  - Role colours: [UMPIRE "cyan", CHIEF_REFEREE "geekblue"; ADMIN red and RESULTS_OPERATOR blue kept] — antd presets unused so far in admin (purple already means qualifying stage / new profile), so no meaning clash.
  - Default role on create: [unchanged, "Nhập kết quả"].
  - What the umpire may do: [start, save, confirm his own matches; amend and reopen hidden]. Chief referee: [as RESULTS_OPERATOR plus amend and reopen].
  - Reassign after OFFICIAL: [no; shown as text].
  - Bulk includes OFFICIAL matches: [no].
  - Umpire double-booked at the same time: [API warning via `showWarnings`; no board badge].
  - Results list "Trọng tài" column on wide screens: [no].
  - Umpire in `MatchBody` (board lines and schedule grid cell): [no].
  - Name on the printed match sheet: [yes, when assigned].
  - Public: [umpire name on the match page meta row; chief referee in event quick facts] / hidden as now (Q6). Name only either way.
  - Public elsewhere (match cards, schedules, bracket, venue board): [no].

**Proposals (answered by the plan's yes; declined = written the project's current way)**
- None beyond Q1. The `ROLE_COLORS` map (A) is the majority way, not a proposal.

**New copy for a person to read** (vi shown; the client also gets en keys; all new)
| Where | vi | Nearest existing |
|---|---|---|
| A | "Trọng tài" · "Tổng trọng tài" · help "Trọng tài: nhập và chốt tỷ số các trận được phân; xem giải." / "Tổng trọng tài: như Nhập kết quả, thêm sửa và mở lại tỷ số." | "Nhập kết quả: chỉ nhập, chốt và sửa tỷ số; xem giải và vận động viên." |
| B | "Tổng trọng tài" · "Chọn tổng trọng tài" · "Không bắt buộc." (reused) | "Địa điểm" / "Chọn địa điểm" |
| C | "· Trọng tài {name}" · "Chưa phân trọng tài" · "Đã phân trọng tài" | "Chốt lúc 14:05 bởi …" |
| D | "Trọng tài: {name}" · "Nhiều trọng tài" · "Phân trọng tài" · "Phân trọng tài · {table} · {session}" · "Áp dụng cho {n} trận chưa chốt của bàn này trong buổi." · "Phân" · "Đã phân trọng tài cho {n} trận" | "Đã cập nhật {n} đăng ký" |
| E | "Tất cả trọng tài" · "Chưa có trận nào được phân cho bạn" | "Tất cả bàn"; "Không có trận nào" |
| F | "Trận này do {name} làm trọng tài; bạn chỉ xem được." | "Trận chưa đủ hai bên nên chưa nhập được tỷ số" |
| G | "Trọng tài: {name}" | "Chữ ký trọng tài:" |
| H | "Phân trọng tài trận" · "Phân trọng tài theo bàn" · "Đổi tổng trọng tài" | "Xếp lịch trận" |
| I | match.umpire "Trọng tài" / "Umpire" · event.quickInfo.chiefReferee "Tổng trọng tài" / "Referee" | match.table "Bàn" / "Table" |

## Cost
- **Project files:** about 40 opened, most of them partially; 5 were plan files (plan.md, the W3/W4/W5 checklists by heading).
- **Searches:** about 30 commands, grouped.
- **Skill files:** 5 read — finding-patterns SKILL, words.md, checklist.md; values SKILL; decisions SKILL. The conventions skill was not re-read; counting follows W5's application of it.
- **Subagents:** none.
- **Not run:** the browser harness and screenshots.
- **Not read:** the API's admin match serializers and the users service (so blocking 1–3 are stated from the contracts and the permission matrix, not from the services); the schedule grid cell beyond its file size.
- The file totals are estimates.
