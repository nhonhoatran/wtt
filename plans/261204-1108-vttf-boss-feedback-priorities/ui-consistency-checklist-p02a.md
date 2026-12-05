# UI consistency checklist, phase 02a (units catalog, player unit history, entry unit)

Read 2026-12-05 from the code in `apps/admin/src`; the code wins if a line and the code disagree. Three kinds of page are built, so there are three checklists. Bound for every count: `apps/admin/src/resources` and `apps/admin/src/pages`. Searches: exact strings below, run over the listed files at once.

## A. Units catalog against list + create/edit pages (the `useCatalogTable` family), from tiers, 8 members of 17 `*-list.tsx` candidates in `resources`

Family = the 8 list files that call `useCatalogTable` (categories, disciplines, event-types, group-scoring-rules, match-formats, ranking-lists, tiers, venues). Left out as non-members: audit-logs, contact-messages, events, imports, pairs, player-claims, players, sponsors, users (own table hooks). Forms: the 8 files that call `CatalogCreatePage` and `CatalogEditPage`.

- [ ] page holder: the Refine `List` with `title` and `headerButtons` = `CreateButton` from `components/crud-page`, shown only when `useCatalogAccess().canCreate` is true; 8 of 8 files for `<List`, `CreateButton resource`, `useCatalogAccess`
- [ ] filter row: `ListFilterBar` with a `search` field (`q`) and an `isActive` select over `ACTIVE_FILTER_OPTIONS`; 8 of 8 files. The units list adds one more `select` field, `kind`, over `UNIT_KIND_LABELS` (a particular of units, no count)
- [ ] table: antd `Table {...tableProps} rowKey="id" scroll={tableScroll}` with `useTableScroll()`; 8 of 8 files
- [ ] columns: `sortColumn` for the data columns, then `statusColumn`, then `actionsColumn((row) => ({ resource, name }))`; 8 of 8 files. `statusColumn` titles itself "Trạng thái" and shows "Đang hiện" / "Đã ẩn" for `isActive`; the shared piece is used, so the column the phase calls "Đang dùng" is this one (the shared piece against the phase's own word)
- [ ] sort: default sort on the first data column through `useCatalogTable(RESOURCE, { field, order })`; 8 of 8 files
- [ ] create/edit: `CatalogCreatePage` with `saveText`, `CatalogEditPage` with `title={(row) => row ? "Sửa: ..." : "Sửa ..."}`, fields in one shared `...Fields` function, and `IsActiveField` last; 8 of 8 files
- [ ] fields: `Form.Item` with `label` and `rules={[{ required: true, message: 'Nhập ...' }]}`, `extra` for hints; `name="name"` and `name="nameEn"` 8 of 8, `name="code"` 5 of 8 (the three without a code are not units, which have one), first field `autoFocus` (6 of 8); the code `extra` reads "Chữ in hoa, số, gạch ngang hoặc gạch dưới. Ví dụ: ..." (5 of 5 code forms)
- [ ] kind field: an antd `Select` over an options constant exported from the form file (`CATEGORY_KIND_OPTIONS` way), 5 of 8 forms hold a `Select`
- [ ] registration: a `CATALOGS` entry in `catalog-routes.tsx` (7 entries; ranking-lists register in `ranking-routes.tsx`) and a menu item in the "Cấu hình" group of `layout/menu-groups.ts`, resource `tournaments`
- [ ] not copied from tiers: its colour, logo, background and order fields and its colour swatch in the name column; units have none of them. Copy of `ColorHexField` is not used

## B. "Chuyển đơn vị" modal and the "Đơn vị thi đấu" section against modal-with-form and player edit sections, from `player-merge-modal.tsx` and `player-form.tsx`, 23 modal files in the bound

- [ ] section holder: an antd `Card title="..."` per block of the player form (`player-form.tsx`, 3 of 3 blocks), stacked in `Flex vertical gap={token.margin}`; the unit section is a fourth `Card` placed under the form in `player-edit.tsx` within `PLAYER_FORM_MAX_WIDTH`, because its table writes through its own endpoint, not through the player form
- [ ] section content: antd `Table` (`size="small"`, `pagination={false}`, `rowKey="id"`) with dates shown `DD/MM/YYYY` (`DISPLAY_DATE_FORMAT`, 9 of 9 date pickers use the constants of `events/event-labels`); the open row marked with a green `Tag` "Hiện tại" the way `statusColumn` marks active rows
- [ ] access: write buttons hidden unless `useCan({ resource: 'players', action: 'update' })`; `player-edit.tsx` already reads it (`canUpdate`), merged profiles are read-only (the same `readOnly` flag)
- [ ] modal: antd `Modal` with `okText`, `cancelText="Hủy"`, `destroyOnHidden`, `onOk={() => form.submit()}`, `okButtonProps.loading`; `cancelText="Hủy"` 18 of 23, `destroyOnHidden` 21 of 23, `onOk=` 18 of 23, `layout="vertical"` 17 of 23
- [ ] write: through `useApiMutation` (`call`, `successText`, `invalidate`, `toastErrors: false` with `problem.text` shown inline); the modal files mostly call `apiFetch` directly (18 of 23, `useApiMutation` 4 of 23), so there is no convention; the newer shared hook is used, with `ApiError.errors` put on the field
- [ ] field: the unit control is `UnitSelect` (new, wraps `useCatalogSelect('units', { labelOf })`, server search over active units), the start date a `DatePicker` through `getValueProps`/`normalize` into `YYYY-MM-DD` (the `dateProps` of `player-form.tsx`; no shared piece, 1 of 9 date pickers writes it this way, so it is written once and exported from the modal file)
- [ ] failure and success: API refusals (`UNIT_STINT_OVERLAP`, `UNIT_INACTIVE`) shown as the field error from `problem.text`; `message.success` text through `successText`; write warnings by `showWarnings` (30 files use it, `useApiMutation` calls it itself)
- [ ] not copied from player-merge-modal: its step-up (`useStepUp`), preview query and `Descriptions`; the transfer needs none of them

## C. Entry "Đơn vị" cell and toolbar action against inline cell editors in a table, from `entry-seed-cell.tsx`, 3 members of 3 candidates (`entry-seed-cell`, `ranking-rules-cell`, `game-score-phone-rows`) in `pages`

- [ ] column: a column object in `entryColumns` (`key`, `title: 'Đơn vị'`, `render`) placed after "CLB"; the cell is editable only when `canUpdate && entry.status === 'CONFIRMED'`, otherwise read-only text, with `'—'` for none (the seed column's own rule, 1 of 1 editable column in this table)
- [ ] editor: a small control (`size="small"`), saved on change/blur and not by a Save button, `aria-label` naming the row ("Đơn vị của ..."); `onBlur`/`onPressEnter` save in 3 of 3 cells
- [ ] write: `useApiMutation` with `call: PATCH /admin/entries/:id` and `toastErrors: false`, error code shown under the control in `Typography.Text type="danger" role="alert"`, value reset to the saved one on a failure (as `EntrySeedCell`)
- [ ] feedback: success refreshes the table through the same `reload` the status actions use; write warnings through `showWarnings` (as `setStatus` in `entry-table.tsx`)
- [ ] add forms: `AddEntryForm` and `AddTeamEntryForm` keep their inline `Flex gap="small" wrap align="center"` row; one more control, `UnitSelect` with `allowClear` and a placeholder "Đơn vị (mặc định theo hồ sơ)", `style` width as the neighbours (named width constants, `LOOKUP_WIDTH`, `TEAM_CLUB_INPUT_WIDTH`); the value is sent only when the operator chose one
- [ ] toolbar: a `Button` with an icon inside the `Space wrap` of `EntriesToolbar`, shown with `canCreate` like "Nhập từ Excel"; runs through `ConfirmActionButton`-style confirm only if it needs one (it is idempotent and fills empty cells only, so no confirm), result text through `message.success` with the counts
- [ ] not copied from entry-seed-cell: its `InputNumber`, Tab navigation between rows (`onTab`, `register`), and its `SEED_TAKEN` code

## Left out, and why

- Colours, spacing and radius: no literal is written; antd `theme.useToken()` values or none (every searched page does this; the 8 catalog files use no colour literal).
- Elements the technology gives for free (table semantics, form labels).
- Responsive layout at 390 px: no convention in the family beyond antd's `scroll` and `Flex wrap`; verified by the browser test viewport, not counted.

## Cost

Files opened: about 30. Searches: 14 grouped greps. Skill files read: `finding-patterns/SKILL.md` and `checklist.md`.
