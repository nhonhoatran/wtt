# UI-consistency checklist — P06a: club / unit ranking table

Snapshot read 2026-12-08 at `main` `db43521`. If this file and the code disagree, the code wins.
Sized as a new page (client units view) plus regions of two admin pages: whole phase.
Scope: admin ranking-list form, admin snapshot preview; client ranking list page (view switch) and new `/rankings/[listCode]/units` page. Theme = Ant Design (admin, Vietnamese literals) and `@kamito/ui-tokens` CSS variables with px literals on a base of 4 (client). No dark mode.
Reference (level 7, chosen): client `rankings/[listCode]/page.tsx` + `RankingAccordionList` (nearest kind: a ranked list with per-row drill-down; imported by no other page, newest of the ranking family); admin `ranking-list-form.tsx` (fields) and `snapshot-preview-page.tsx` + `snapshot-rank-table.tsx` (preview). Conditional fields follow `category-form.tsx` (`Form.useWatch`, 17 files use it).

## Admin: ranking-list form (`ranking-list-form.tsx` → new `ranking-list-unit-table-fields.tsx`)
- Fields are plain `Form.Item` with `label` + `extra` hint, Vietnamese sentence case, no section headers; boolean = `Switch` with `valuePropName="checked"` (14 uses in resources), choice of 2 = `Radio.Group options` (like "Đơn / đôi"), number = `InputNumber min precision={0} suffix` (like "Thời hạn điểm … suffix ngày").
- Order: new block right after "Phân biệt hạng trong vòng bảng", before "Thứ tự hiển thị". Switch "Bảng xếp hạng đơn vị", extra "Bật để dựng thêm bảng xếp hạng theo đơn vị (Đoàn, Ngành, CLB) cùng mỗi kỳ chốt."
- Shown only when the switch is on (`Form.useWatch('unitTableEnabled')`, `category-form.tsx` pattern): Radio "Cách cộng điểm đơn vị" (`UNIT_AGGREGATION_LABELS`), `InputNumber` "Số VĐV được tính" `min={1} max={50} suffix="VĐV"` only for TOP_N with `rules` required "Nhập số VĐV được tính", Select "Loại đơn vị" `allowClear placeholder="Mọi loại"` from `UNIT_KIND_LABELS` (same source as `unit-form.tsx`).
- Hint on the switch when editing: "Áp dụng từ bản nháp dựng sau. Kỳ đã công bố giữ nguyên."
- Server 422 on `unitTopN` lands on the field through the existing `CatalogEditPage` error mapping (no own toast).
- [ ] Switch off: form looks exactly as today plus one switch row.
- [ ] Create defaults: switch off, aggregation ALL (initialValues), no N.

## Admin: snapshot preview (`snapshot-preview-page.tsx`)
- Page: `Flex vertical gap="middle"`: `BackLink`, title row (`Typography.Title level={3}` + `StatusTag`, actions right), `Descriptions size="small" bordered column={{ xs: 1, md: 3 }}`, alerts, then the table.
- New `Descriptions.Item` "Số đơn vị" only when `_count.unitRows > 0` (column count stays responsive).
- Two tables → antd `Tabs` with `items` (pattern of `event-hub-page.tsx`), labels "Vận động viên" / "Đơn vị"; **no Tabs at all** when the snapshot has no unit rows (DOM as today).
- `SnapshotUnitRankTable` copies `SnapshotRankTable` structure: `useTable` server paging (`resource: ranking-snapshots/:id/unit-rows`, `syncWithLocation: false` for the second tab so it does not fight the player table URL), `ListFilterBar` search placeholder "Tìm theo tên hoặc mã đơn vị", `useTableScroll`, `useListPageSize`, `rowKey="unitId"`.
- Columns: "Hạng" (sorter), "Biến động" (`SnapshotMovementCell`), "Đơn vị" (`code · name`), "Loại" (`UNIT_KIND_LABELS`), "Số VĐV tính" right, "Điểm" right (sorter). Same titles/alignment as the player table where the meaning is the same.
- Expanded row: `SnapshotUnitContributorsTable` = small antd `Table size="small" pagination={false}` like `SnapshotBreakdownTable`; "VĐV" via `playerCodeName`, "Số kết quả", "Điểm" right, "Tính vào tổng" text "Có"/"Không" (not colour only).
- [ ] 390 px: tabs scroll, table uses `useTableScroll`, no page-level horizontal scroll.

## Client: view switch (both ranking list pages)
- `PillNav` (8 files) — `variant="tabs"` is already used by `RankingListSwitcher` for lists, so the view switch uses the default **pill** variant (as the stage chooser on `events/[slug]/players/[subEventCode]`), placed directly under `RankingListSwitcher`, above `FilterForm`/note.
- Items: "Vận động viên" → `/rankings/:code`, "Đơn vị" → `/rankings/:code/units`; `label` = `rankings.views.label`. Rendered only when `list.hasUnitTable`; otherwise markup identical to today.
- [ ] `aria-current="page"` on the current view; works without JS (links).

## Client: units page (`rankings/[listCode]/units/page.tsx`)
- Holder order mirrors the reference: `<main id="content" className="container">` → `RankingPageHeader` (same breadcrumb, `h1.page-title` = list name, updated line) → `RankingListSwitcher` → view switch → rule note (`p` with `styles.intro`-like muted 14px, two sentences: rule + attribution) → `h2.result-count` → board or `EmptyState` → `p.snapshot` note → `PaginationLinks` (7 pages use it). No `FilterForm` (no search on units).
- Board: reuse `ranking-accordion.module.css` grid as is (7 desktop columns ≥700px, 4-area mobile grid): rank / change (`RankMovement`) / unit (name + code badge in the `player` slot; badge styled like `.tier`) / kind (in the `club` slot, inline under name on mobile like `.clubInline`) / players counted (`count` slot) / points / chevron. Header row labels: Hạng, Thay đổi, Đơn vị, Loại, Số VĐV tính, Điểm.
- Row = native `<details>`/`<summary>` (`RankingAccordionList` pattern, 4 files use `<details>`); no link inside `<summary>`.
- Panel = `.panel` + `.panelHead` (`h3.panelTitle` "VĐV đóng góp – {name}") + a real `<table className={styles.breakdown}>` with `caption.visually-hidden`, columns VĐV (link `text-link` to profile when `slug`, else plain name), Số giải (`wideCol`), Điểm (`pointsCol`), Tính (`wideCol`, text). Not-counted rows: new `.notCounted` class = `color: var(--color-text-muted)` plus visible "Không tính" text in the meta line on mobile. `tfoot` "Tổng điểm" = unit points.
- New CSS only in `ranking-accordion.module.css`: `.unitCode` (copy of `.tier` values via the same tokens) and `.notCounted`. No new literals off the 4 base; no new colours.
- Empty: `EmptyState` with `units.empty` when snapshot has no unit rows; `rankings.pending` when no snapshot.
- [ ] 390×844: summary grid fits (name wraps with `overflow-wrap:anywhere`), no horizontal scroll; 1440: same widths as the player board.
- [ ] Focus ring: existing `.summary:focus-visible`; links use global focus.
- [ ] Metadata title "Bảng xếp hạng đơn vị {list}"; page not added to sitemap.

## Copy (client `rankings.views.*`, `rankings.units.*`, vi + en; admin Vietnamese literals)
- New keys listed in phase-06a step 10. Reuse existing: `rankings.rank`, `change`, `points`, `total`, `snapshotNote`, `pending`, `common.resultCount`.
- Tone: short sentence case, "VĐV" abbreviation as in admin and `rankings.search`.
- [ ] `i18n-keys.test.ts` parity passes; keys added only inside `rankings` (shared file with V5a/V5c lanes).

## Searches (must return only the listed files after the change)
- **T1** `<RankingListSwitcher` → `rankings/[listCode]/page.tsx`, `rankings/[listCode]/units/page.tsx`.
- **T2** `RankingViewSwitch` → the two ranking list pages + its own file.
- **T3** `<details` in `components/rankings` → `ranking-accordion-list.tsx`, `unit-ranking-accordion-list.tsx`.
- **T4** `SnapshotMovementCell` in admin → existing 2 users + `snapshot-unit-rank-table.tsx`.
- **T5** `UNIT_KIND_LABELS` in admin → `unit-form.tsx`, `player-unit-history-section.tsx`, `ranking-list-unit-table-fields.tsx`, `snapshot-unit-rank-table.tsx`.
- **T6** hex colours / new px values in the changed CSS → none.

Cost: ~30 project files opened, ~25 searches; skill files read: `finding-patterns/SKILL.md`.
