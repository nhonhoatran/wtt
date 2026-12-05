# UI consistency checklist, phase 02a (units catalog, player unit history, entry unit)

Read 2026-12-05 from the code in `apps/admin/src` and `apps/client/src`; the code wins if a line and the code disagree. Four kinds of page are built, so there are four checklists (A to C admin, D public). Bound for every count: `apps/admin/src/resources` and `apps/admin/src/pages`. Searches: exact strings below, run over the listed files at once.

## A. Units catalog against list + create/edit pages (the `useCatalogTable` family), from tiers, 8 members of 17 `*-list.tsx` candidates in `resources`

Family = the 8 list files that call `useCatalogTable` (categories, disciplines, event-types, group-scoring-rules, match-formats, ranking-lists, tiers, venues). Left out as non-members: audit-logs, contact-messages, events, imports, pairs, player-claims, players, sponsors, users (own table hooks). Forms: the 8 files that call `CatalogCreatePage` and `CatalogEditPage`.

- [ ] page holder: the Refine `List` with `title` and `headerButtons` = `CreateButton` from `components/crud-page`, shown only when `useCatalogAccess().canCreate` is true; 8 of 8 files for `<List`, `CreateButton resource`, `useCatalogAccess`
- [ ] filter row: `ListFilterBar` with a `search` field (`q`) and an `isActive` select over `ACTIVE_FILTER_OPTIONS`; 8 of 8 files. The units list adds one more `select` field, `kind`, over `UNIT_KIND_LABELS` (a particular of units, no count)
- [ ] table: antd `Table {...tableProps} rowKey="id" scroll={tableScroll}` with `useTableScroll()`; 8 of 8 files
- [ ] columns: `sortColumn` for the data columns (5 of 8 lists also hold plain `Table.Column`s), then `statusColumn`, then `actionsColumn((row) => ({ resource, name }))`. `statusColumn` titles itself "Trạng thái" and shows "Đang hiện" / "Đã ẩn" for `isActive`; the shared piece is kept, so the column the phase calls "Đang dùng" is this one (decided)
- [ ] sort: default sort on the first data column through `useCatalogTable(RESOURCE, { field, order })`; 8 of 8 files
- [ ] create/edit: `CatalogCreatePage` with `saveText`, `CatalogEditPage` with `title={(row) => row ? "Sửa: ..." : "Sửa ..."}`, fields in one shared `...Fields` function, and `IsActiveField` last with its default hint (8 of 8 files use the default); 8 of 8 files
- [ ] fields: `Form.Item` with `label` and `rules={[{ required: true, message: 'Nhập ...' }]}`, `extra` for hints; `name="name"` and `name="nameEn"` 8 of 8, `name="code"` 5 of 8 (the three without a code are not units, which have one), first field `autoFocus` (6 of 8); the code `extra` reads "Chữ in hoa, số, gạch ngang hoặc gạch dưới. Ví dụ: ..." (5 of 5 code forms)
- [ ] kind field: an antd `Select` over an options constant exported from the form file (`CATEGORY_KIND_OPTIONS` way), 5 of 8 forms hold a `Select`
- [ ] registration: a `CATALOGS` entry in `catalog-routes.tsx` (7 entries; ranking-lists register in `ranking-routes.tsx`) and a menu item in the "Cấu hình" group of `layout/menu-groups.ts`, resource `tournaments`
- [ ] not copied from tiers: its colour, logo, background and order fields and its colour swatch in the name column; units have none of them. Copy of `ColorHexField` is not used

## B. "Chuyển đơn vị" modal and the "Đơn vị thi đấu" section against modal-with-form and player edit sections, from `player-merge-modal.tsx` and `player-form.tsx`, 23 modal files in the bound

- [ ] section holder: an antd `Card title="..."` per block of the player form (3 of 3 blocks); the unit section is a fourth `Card` placed under the form in `player-edit.tsx` inside a `div` with `marginTop: token.margin`, within `PLAYER_FORM_MAX_WIDTH`, because its table writes through its own endpoints, not through the player form
- [ ] section content: antd `Table` (`size="small"`, `pagination={false}`, `rowKey="id"`) with dates shown `DD/MM/YYYY` (`DISPLAY_DATE_FORMAT`, 9 of 9 date pickers use the constants of `events/event-labels`); the open row marked with a green `Tag` "Hiện tại" the way `statusColumn` marks active rows
- [ ] access: write buttons hidden unless `useCan({ resource: 'players', action: 'update' })`; `player-edit.tsx` already reads it (`canUpdate`), merged profiles are read-only (the same `readOnly` flag)
- [ ] modal: antd `Modal` with `okText`, `cancelText="Hủy"`, `destroyOnHidden`, `onOk={() => form.submit()}`, `okButtonProps.loading`; `cancelText="Hủy"` 18 of 23, `destroyOnHidden` 21 of 23, `onOk=` 18 of 23, `layout="vertical"` 17 of 23
- [ ] write: through `useApiMutation` (`call`, `successText`, `toastErrors: false`); the modal files mostly call `apiFetch` directly (18 of 23, `useApiMutation` 4 of 23), so there is no convention; the newer shared hook is used. A 422 puts `ApiError.errors` on the field it names; any other failure (offline, 5xx, 403) is a `message.error`, never a field error. The row actions "Sửa" and "Xóa" (confirm through `ConfirmActionButton`) use the existing PATCH and DELETE endpoints. "Xóa" lets its error reach `ConfirmActionButton` (shared failure and "đang được dùng" handling) and runs delete, then refetch, then the success toast, as venue tables, catalog delete and entry "Rút" do. The row is called "dòng lịch sử đơn vị" everywhere (delete texts, edit success, edit title "Sửa dòng lịch sử đơn vị", audit labels)
- [ ] field: the unit control is `UnitSelect` (new, wraps `useCatalogSelect('units', { labelOf })`, server search over active units); the start date is an antd `DatePicker` that keeps Dayjs in the form and formats `YYYY-MM-DD` on submit with `DATE_ONLY_FORMAT` (as `session-form-modal`); the same modal edits a stint (adds "Đến ngày", empty = current unit)
- [ ] failure and success: field refusals (`UNIT_STINT_OVERLAP`, a 422 naming `fromDate`, `toDate` or `unitId`) shown under the field they name; `message.success` text through `successText`; write warnings by `showWarnings` (`useApiMutation` calls it itself); a failed load of the history is the shared `LoadError inline` with a retry (20 files use `LoadError`)
- [ ] not copied from player-merge-modal: its step-up (`useStepUp`), preview query and `Descriptions`; the transfer needs none of them

## C. Entry "Đơn vị" cell and toolbar action against inline cell editors in a table, from `entry-seed-cell.tsx`, 3 members of 3 candidates (`entry-seed-cell`, `ranking-rules-cell`, `game-score-phone-rows`) in `pages`

- [ ] column: a column object in `entryColumns` (`key`, `title: 'Đơn vị'`, `render`) placed after "CLB"; the cell is editable only when `canUpdate && entry.status === 'CONFIRMED'`, otherwise read-only text, with `'—'` for none (the seed column's own rule, 1 of 1 editable column in this table)
- [ ] editor: a small control (`size="small"`), saved on change/blur and not by a Save button, `aria-label` naming the row ("Đơn vị của ..."); `onBlur`/`onPressEnter` save in 3 of 3 cells
- [ ] write: `useApiMutation` with `call: PATCH /admin/entries/:id` and `toastErrors: false`; only the cell's own refusals (`UNIT_INACTIVE`, `UNIT_NOT_FOUND`) go in `Typography.Text type="danger" role="alert"` under the control, with `status="error"` and `aria-invalid` (3 of 3 cells set it); any other failure is a `message.error` ("Không lưu được đơn vị") and the value goes back to the saved one. `EntrySeedCell` keeps a taken seed in the box and resets only on the other failures
- [ ] feedback: success refreshes the table through the same `reload` the status actions use; write warnings through `showWarnings` (as `setStatus` in `entry-table.tsx`)
- [ ] add forms: `AddEntryForm` and `AddTeamEntryForm` keep their inline `Flex gap="small" wrap align="center"` row; one more control, `UnitSelect` with `allowClear`, width as the neighbours (named constants). The add-player form prefills the players' shared current unit (`defaultEntryUnit` over the lookup items; empty with the placeholder "Đơn vị (mặc định theo hồ sơ)" when they differ or have none) and sends `unitId` only when the operator picked one; clearing the prefilled unit means "use the profile default" and sends nothing (no unit is set later, in the entries-list cell). The add-team form has no profile to take from: placeholder "Đơn vị (không bắt buộc)", sent only when chosen
- [ ] toolbar: a `Button` with an icon inside the `Space wrap` of `EntriesToolbar`, shown with `canUpdate` (the endpoint needs tournaments update, unlike "Nhập từ Excel" which uses `canCreate`); no confirm (idempotent, fills empty units of confirmed entries only); result text through `message.success` with the counts; the ambiguous-pair warning is a code that `WARNING_LABELS` maps to Vietnamese
- [ ] not copied from entry-seed-cell: its `InputNumber`, Tab navigation between rows (`onTab`, `register`), and its `SEED_TAKEN` code

## D. Public player profile: the unit line and "Lịch sử đơn vị" section against the other sections of `players/[slug]` (client)

Bound: `apps/client/src/components/players` and `apps/client/src/app/[locale]/players/[slug]`. Siblings: upcoming, results, current ranks, events, bio, and the hero.

- [ ] section: `section` with `aria-labelledby` and an `h2.section-title` (4 of 4 siblings); hidden entirely when the history is empty (the spec: without units nothing changes)
- [ ] dates: through `lib/format-date-time.ts` with the locale (32 client files use these helpers; none slices a date by hand); the month-and-year form is `formatMonthYear`, written from parts because vi-VN prints "tháng 03, 2026"
- [ ] row box: border, `var(--radius-card)` and surface like `.currentRanks li`; the padding stays on the 4px base (8px 12px)
- [ ] unit name: plain text, no link (there is no unit page); localized with `pickLocalized`; "nay" from the dictionary after the en dash
- [ ] hero line: the unit and the club are written the same way, in `.club` with no hidden label; a registered unit replaces the free-text club; missing `unit` and `unitHistory` default to none
- [ ] words: only from the vi/en dictionaries (parity checked by the i18n keys test)

## Left out, and why

- Colours, spacing and radius: no literal is written; antd `theme.useToken()` values or none (every searched page does this; the 8 catalog files use no colour literal).
- Elements the technology gives for free (table semantics, form labels).
- Responsive layout at 390 px: no convention in the family beyond antd's `scroll` and `Flex wrap`; verified by the browser test viewport, not counted.

## Cost

Files opened: about 30. Searches: 14 grouped greps. Skill files read: `finding-patterns/SKILL.md` and `checklist.md`.
