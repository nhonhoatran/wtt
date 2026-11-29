# Phase 12 — Admin UI: player-claim inbox (Wave 1)

Cook: `/ck:cook plans/261129-1018-player-claim-and-online-registration/phase-12-admin-ui-player-claims.md`
Blocked by: P02, P03. Parallel with P04–P11, P13 (codes against the contract; real-API smoke happens in P15).

## Step 0 (mandatory, first)
**Run `ui-consistency:finding-patterns`.** The lead runs it and pastes the checklist below before hand-off.
player-claim inbox against **resource list** (`resources/<x>/<x>-list.tsx`: Refine `List` + `useTable` + `ListFilterBar` + `Table`) — from `resources/content/contact-message-list.tsx` (chosen, level 7: nearest in kind — the only inbox with a status filter and a row action opening an overlay; tied on date added 2026-11-19 / last changed 64c8b69 with sponsor-list, content-lists) — 19 members of 21 candidates (removed: `catalog-routes.tsx` route table, `player-claims/player-claim-list.tsx` stub) in apps/admin + `@kamito/ui-tokens` antd theme (`app.tsx` ConfigProvider `antdTheme`; spacing = antd default scale, base 4; no DESIGN.md) — read 2026-11-29. Modal lines count the 21 `<Modal` files of apps/admin.

**Blocking, to check (not UI; owned by P02/P06):** `providers/data-provider.ts` sends list filters as `filter[status]` / `filter[kind]` (`q`, `page`, `pageSize`, `sort` plain); the P02 contract writes `?status=&kind=`. 19 of 19 list members load through `useTable` → data-provider. The API must accept `filter[...]` (as `common/pagination/pagination-query.ts` does) or the page cannot use `useTable`.

- [x] page holder — Refine `List` with a **string** `title` (Refine's PageHeader renders it as an h4) — the majority, 17 of 18 `List` members (contact-message-list passes a node, so its title is no heading); `List` itself 18 of 19 (event-list writes `PageHeader`+`Card`). search: `<List`, `title=` over the 19.
- [x] verify banner — position no list member has: `<Alert type="warning" showIcon message={CLAIM_VERIFY_BANNER}>` (type="warning" in 21 files, e.g. entries-tab, player-merge-modal), placed above the filter row inside `Flex vertical gap="middle"` as ranking-snapshots-page stacks its tracker (1 list member).
- [x] filter row — shared `ListFilterBar` (19 of 19): `{kind:'search', field:'q'}` + `{kind:'select', field:'status'}` + `{kind:'select', field:'kind'}`, options as `*_OPTIONS` from the labels file; default PENDING through `useTable({ filters: { initial: [...] } })` (on the scale, new here: 1 file, `components/import-preview-table.tsx`).
- [x] table — `useTable({ resource, syncWithLocation: true, pagination: { pageSize: useListPageSize() }, sorters: { initial: [{ field: 'createdAt', order: 'desc' }] } })` (syncWithLocation 19/19; `useListPageSize` 18/19 except user-list) + `<Table {...tableProps} rowKey="id" scroll={useTableScroll()}>` (19/19) — shared pieces.
- [x] cells — empty value `'—'` (12 of 21 list files); player = `<Link to={`/players/${id}/edit`}>` (4 files) with code via `playerCodeName`/secondary text, inactive/merged as player-list's `<Tag>Ngừng hoạt động</Tag>` / `<Tag>Đã gộp</Tag>` strings; NEW_PROFILE shows proposed name + birth year only. Date-time: **no convention** — dayjs `'HH:mm DD/MM/YYYY'` local `formatTime` 3, content `dateTime` 2, seconds 1; the two newest (contact-message-list, content-lists, 2026-11-19) use `dateTime` from `resources/content/content-labels.ts` — level 5.
- [x] status + kind + other-claims — `<Tag color={CLAIM_STATUS_COLORS[s]}>{CLAIM_STATUS_LABELS[s]}</Tag>` with separate `_LABELS` / `_COLORS` / `_OPTIONS` maps — the majority, 4 of 4 enum-status members; 8 maps in 7 label files, `{label, tone}` only in the two P03 stubs (reshape `player-claim-labels.ts`; neutral = `undefined`, not `'default'`); "Có yêu cầu khác cho VĐV này" as `<Tag color="orange">` like snapshots' dirty tag / entries' "Ghi đè" (2 files).
- [x] actions column — `key="actions" title="Thao tác"` (14 of 14 members with actions), `<Space size="small">` of `size="small"` buttons: Duyệt / Từ chối / Xem xét / Gỡ liên kết open the decision or review modal (a note or reason is needed, so no confirm box); gate by `useCan({...}).data?.can ?? false` (15 files).
- [x] decision modal (approve / reject / revoke) — antd `Modal` with `destroyOnHidden` (19/21), `cancelText="Hủy"` (17/21), `okButtonProps={{ loading }}` or `confirmLoading` (15/21), `width` 640 (11 of 13 that set one, as a named constant), body `Flex vertical gap` (10/21) + `Form layout="vertical"` (14/21). Note/reason = `Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX}` from `@kamito/shared` (shared constant in 7 of 8 modal reason fields; player-merge's literal 500 is the exception); revoke's min 3 shown as `help="Lý do tối thiểu 3 ký tự"` with OK disabled until met (6 of 8). Counter: none — the majority, 7 of 8 (ranking-rules-save-modal is the one with `showCount`); goes against the phase text "counter".
- [x] new-profile review modal — form fields written like `players/player-form.tsx`: fullName `Input` (`required, whitespace`), gender `Radio.Group optionType="button" options={GENDER_OPTIONS}`, birthDate `DatePicker format={DISPLAY_DATE_FORMAT}` → `DATE_ONLY_FORMAT` (6 of 7 form DatePickers / 7 files), club `Input`. Candidates: `<Table size="small">` inside the modal (2 of 21 modals have a table; draw-seed-suggestion-modal writes it small). Two panes: no modal has them — `Row gutter={[token.margin, token.margin]}` + `Col xs={24}` split as dashboard-page writes columns (1 file), stacked at 390; width: nearest wide modal is auto-schedule's 900 (1 file). Loading `Skeleton active` / failure inline Alert as player-merge-modal; `useQuery({ gcTime: 0 })`.
- [x] confirms — "Liên kết hồ sơ này" (`size: 'small'`) and the "Đã kiểm tra trùng" step through the shared `ConfirmActionButton` / `useConfirmAction` (19 files; `Popconfirm` 0 files, `modal.confirm` by hand 3) — the shared piece, against the phase text's "Popconfirm". "Tạo hồ sơ & duyệt" hidden unless `useCan({ resource:'players', action:'create' })`. Public/private tags: reuse player-list's "Hồ sơ công khai" / "Ẩn hồ sơ" rather than new "Công khai"/"Riêng tư".
- [x] what happens — success `message.success('Đã …')` then `showWarnings(message, warningsOf(res))` (29 files); a failure inside a modal = `<Alert type="error" showIcon>` at the top of its body (14 of 21), message from `CLAIM_ERROR_MESSAGES[error.code] ?? error.message` (`ApiError`); 422 field errors → `form.setFields` from `error.errors` (5 of 21, session-form way); a row-action failure outside a modal = `message.error(error instanceof ApiError ? error.message : 'Không thực hiện được')` (21 files).
- [x] not copied from contact-message-list: its node title with the count `Tag` and literal `marginInlineStart: 8`, its `Drawer` detail, its hand-built `filter%5Bstatus%5D=` count URL, its one-line JSX. Colour and spacing through the theme instead: `gap="small"|"middle"` (46 / 25 files) or `token.margin*` (`theme.useToken()`, 61 files), Tag colours as antd presets; no px literal.


## File ownership (this phase only)
- `apps/admin/src/resources/player-claims/**`: replace stub `player-claim-list.tsx`; take over `player-claim-labels.ts`; create `player-claim-actions.tsx`, `player-claim-decision-modal.tsx`, `player-claim-filters.ts`, `new-profile-review-modal.tsx`, `new-profile-candidates.tsx`, `new-profile-form-values.ts`
- Tests: `apps/admin/test/player-claim-labels.test.mjs`, `apps/admin/test/browser/player-claims.{browser.mjs,fixture.tsx,html}`
- Must not touch: `app.tsx`, `menu-groups.ts`, `i18n/vi.ts`, `write-warnings.ts`, audit labels (P03-owned; ask lead for changes).

## Context Links
- Inbox precedent: `apps/admin/src/resources/content/contact-message-list.tsx`; list hooks/pagination as used there; `apps/admin/src/api/{http-client.ts,write-warnings.ts}` (`apiFetch`, `showWarnings`, `warningsOf`); player edit route `/players/:id/edit`
- Browser fixture precedent: `apps/admin/test/browser/player-consent.browser.mjs` (+ fixture/html), run via `pnpm test:admin-browser`

## Consumes (from Wave 0, exact)
- API (P02 contract; implemented by P06), base `/admin`, permission `players.update` unless noted:
  - `GET /admin/player-claims?status=PENDING|APPROVED|REJECTED|REVOKED|CANCELLED&kind=CLAIM_EXISTING|NEW_PROFILE&q=&page=&pageSize=` → paginated `AdminPlayerClaimRow {id, kind, status, createdAt, reviewedAt, note, publicUser:{id,email,name}, player:{id,code,fullName,publicDisplayName,club,birthYear,isActive,merged}|null, proposed:{fullName, gender:'MALE'|'FEMALE'|null, birthYear:number|null, club}|null, otherActiveClaims}`
  - `GET /admin/player-claims/:id/review` (NEW_PROFILE) → `{data: AdminClaimReview {claimId, proposed:{fullName, gender, birthDate:'YYYY-MM-DD', club}, candidates: AdminPlayerCandidate {id,code,fullName,publicDisplayName,club,gender,birthYear,isPublicProfile,linkedToAccount,match:'NAME'|'NAME_YEAR'}[] ≤10}}`
  - `POST /admin/player-claims/:id/approve {note?}` (CLAIM_EXISTING) · `/reject {note?}` (both) → `{data, warnings?}`; `POST /admin/player-claims/:id/revoke {reason}` (3..500)
  - `POST /admin/player-claims/:id/create-player {fullName 2..120, gender, birthDate YYYY-MM-DD, club?|null, note?}` — **`players.create`** → `{data:{claim, playerId}, warnings?}` (new Player is private: `isPublicProfile:false`, `noindex:true`)
  - `POST /admin/player-claims/:id/link {playerId, note?}` → `{data, warnings?}`
  - Errors: `CLAIM_NOT_PENDING`, `CLAIM_NOT_APPROVED`, `CLAIM_KIND_MISMATCH`, `ALREADY_LINKED`, `PLAYER_ALREADY_CLAIMED`, `PLAYER_UNAVAILABLE`, `PLAYER_CONFLICT` (409); field errors `errors.{fullName,birthDate,…}` (422); note ≤500 chars, no control chars (else 422).
  - Warning `ACCOUNT_NOTICE_DELAYED` (label already in `write-warnings.ts`).
- Wiring (P03): route `/player-claims` (`RequireAccess players update`), menu item, `vi.ts` title; stub export `PlayerClaimList()`.
- Labels (P03-created, now yours): `player-claim-labels.ts` (status labels/tones, kind labels `CLAIM_EXISTING 'Nhận hồ sơ có sẵn'` / `NEW_PROFILE 'Hồ sơ mới'`, both banners, action labels "Tạo hồ sơ & duyệt" / "Liên kết hồ sơ này", error messages incl. `CLAIM_KIND_MISMATCH`, `ALREADY_LINKED`).
- Existing: refine `useCan({ resource: 'players', action: 'create' }).data?.can` (pattern in `entries-tab.tsx:23`), `@tanstack/react-query`, player edit route `/players/:id/edit`.

## Overview
Priority P1. Status: completed (2026-11-29). Open: the 12 unticked UI-consistency items below have no per-item evidence; covered by admin browser suite (47/47). "Yêu cầu liên kết VĐV" inbox: filter/search (status, kind), approve/reject with visitor-facing note, revoke approved links with internal reason, and for self-declared new profiles (decided 2026-11-29 by user): review with dedupe candidates → "Liên kết hồ sơ này" or edit fields → "Tạo hồ sơ & duyệt", or reject.

## Key Insights
- Banner: "Xác minh danh tính ngoài ứng dụng trước khi duyệt. Duyệt chỉ tạo liên kết, không bật hồ sơ công khai."
- `otherActiveClaims > 0` → warning tag "Có yêu cầu khác cho VĐV này".
- Note field label: "Ghi chú gửi người xem (hiển thị trong email và trang tài khoản)", max 500, counter. Revoke reason labelled internal.
- 409 codes → Vietnamese messages via labels; `PLAYER_ALREADY_CLAIMED` suggests revoking the other link first.
- New-profile review modal (opens on "Xem xét" for PENDING NEW_PROFILE; loads `GET :id/review` on open, never caches in list state): left = editable form prefilled from `proposed` (fullName, gender, birthDate `DatePicker` date-only `DD/MM/YYYY` → `YYYY-MM-DD`, club) + note; right = candidates table (code, name, alias, club, gender, birth year, "Công khai"/"Riêng tư", tag "Đã liên kết tài khoản", match tag) with "Liên kết hồ sơ này" (Popconfirm) per row; footer "Tạo hồ sơ & duyệt" (hidden unless `useCan({resource:'players', action:'create'})`), "Từ chối". Banner: new-profile text from labels. Candidates present → "Tạo hồ sơ" requires a confirm "Đã kiểm tra trùng". On close the form state is dropped (no DOB left in memory/query cache: `gcTime 0` for the review query).
- Full DOB shown only in this modal; list shows birth year.

## Requirements
Columns: created, kind tag, account (name + email), player (code, fullName, alias, club, birthYear, inactive/merged tags, link to edit) **or** proposed (fullName, gender, birth year, club) for NEW_PROFILE without player, other claims, status, actions (CLAIM_EXISTING PENDING: Duyệt / Từ chối; NEW_PROFILE PENDING: Xem xét; APPROVED: Gỡ liên kết + link to player). Filters: status (default PENDING), kind. Files <200 lines.

## Implementation Steps
0. Apply checklist.
1. Labels/filters/new-profile form-values pure helpers (`proposed` → form values, form → `create-player` body: trims, blank club → null, dayjs → `YYYY-MM-DD`) + `node --test` unit test.
2. List page, actions, decision modal, new-profile review modal + candidates.
3. Browser fixture (Vite + Playwright Chromium, 390 and 1440): approve sends `{note}`; reject; revoke requires reason ≥3; 409 shows message; warning toast shows label; NEW_PROFILE row shows proposed name + birth year, no full DOB in list DOM; review modal: edited fullName sent in `create-player` body with `birthDate:'2010-05-04'`; candidate "Liên kết hồ sơ này" sends `{playerId}` to `/link`; `ALREADY_LINKED` message; without `players.create` the create button is absent; modal layout usable at 390.

## Checks
```bash
cd /f/wtt && set -a && . test-results/261128-public-account/test.env && set +a
pnpm --filter @kamito/admin typecheck && pnpm --filter @kamito/admin lint && pnpm --filter @kamito/admin test && pnpm --filter @kamito/admin build
node --test --test-concurrency=1 apps/admin/test/browser/player-claims.browser.mjs
```

## Todo List
- [x] Step 0 checklist applied
- [x] Helpers + unit test
- [x] List + actions + decision modal
- [x] New-profile review modal (edit, candidates, link, create)
- [x] Browser fixture green; build green

## Success Criteria
Admin checks green; P15 smoke against real API approves a claim and creates a profile from a new-profile request end to end.

## Risk Assessment
| Risk | L×I | Mitigation |
|---|---|---|
| Contract drift from P06 | M×M | Types from shared; P15 smoke |
| BTC approves without verifying | M×H | Banner + revoke action |
| BTC creates a duplicate | M×M | Candidates beside the form; confirm when candidates exist; merge remains |

## Security Considerations
UI hides only; API enforces `players.update` / `players.create`. No HTML rendering of notes. Proposed DOB fetched per modal open, not kept in list cache.

## Next Steps
Feeds P15, P16. Rollback: revert to stub.

## Lead decisions 2026-11-29
- Reason/note fields written inside each modal (user decision; no new shared component). Confirmations use the shared `ConfirmActionButton`/`useConfirmAction` (not Popconfirm). Modal width: a constant in each new modal file. Date-time cells reuse `dateTime` from `resources/content/content-labels.ts`. No character counter. Label maps: the family's separate `_LABELS`/`_COLORS`/`_OPTIONS` shape (reshape P03's `{label,tone}` stubs in the file you own); P13 keeps its own colour map and does NOT import from P12's labels file.
- API facts from W1: list filters are sent by the Refine data provider as `filter[status]`/`filter[kind]` (claims) and `filter[eventId]`/`filter[subEventId]`/`filter[status]` (registrations) — use `useTable` normally. Success bodies `{data, warnings?}`; errors `{error:{code}}`. Registration pending counts: `GET /admin/events/:eventId/registration-counts` → `[{subEventId, pending}]` (sum client-side for totals). Event window validation errors come as `fields['registrationWindow.closesTime']` (wall-clock order) or `fields.registrationWindow` (post-conversion) — match on the `registrationWindow` key prefix. Event view returns `registrationWindow: {opensDate,opensTime,closesDate,closesTime,…} | null`.
