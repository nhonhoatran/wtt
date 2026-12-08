import { UNIT_KIND_LABELS, type UnitKind } from '@kamito/shared';
import { getDefaultSortOrder, useTable } from '@refinedev/antd';
import { Table } from 'antd';
import { ListFilterBar } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { SnapshotMovementCell } from './snapshot-movement-cell';
import { SnapshotUnitContributorsTable, type UnitContributorItem } from './snapshot-unit-contributors-table';

interface SnapshotUnitRow {
  unitId: string;
  unitCode: string;
  unitName: string;
  unitKind: UnitKind;
  rank: number;
  movement: number | null;
  points: number;
  playersCounted: number;
  contributors: UnitContributorItem[];
}

/** Server-side paged and sorted unit rows of one snapshot, with contributing players expandable per unit. */
export function SnapshotUnitRankTable({ snapshotId }: { snapshotId: string }) {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  // Not synced with the URL: the player tab on the same page owns the query string.
  const { tableProps, searchFormProps, sorters, filters, setFilters, setCurrentPage } = useTable<SnapshotUnitRow>({
    resource: `ranking-snapshots/${snapshotId}/unit-rows`,
    syncWithLocation: false,
    pagination: { pageSize },
    sorters: { initial: [{ field: 'rank', order: 'asc' }] },
  });

  return (
    <div>
      <ListFilterBar searchForm={searchFormProps.form} filters={filters} setFilters={setFilters} setCurrentPage={setCurrentPage} fields={[{ kind: 'search', field: 'q', placeholder: 'Tìm theo tên hoặc mã đơn vị' }]} />
      <Table<SnapshotUnitRow>
        {...tableProps}
        rowKey="unitId" scroll={tableScroll}
        expandable={{ rowExpandable: (row) => row.contributors.length > 0, expandedRowRender: (row) => <SnapshotUnitContributorsTable items={row.contributors} /> }}
      >
        <Table.Column<SnapshotUnitRow> dataIndex="rank" title="Hạng" sorter defaultSortOrder={getDefaultSortOrder('rank', sorters)} />
        <Table.Column<SnapshotUnitRow> dataIndex="movement" title="Biến động" sorter defaultSortOrder={getDefaultSortOrder('movement', sorters)} render={(movement: number | null) => <SnapshotMovementCell movement={movement} />} />
        <Table.Column<SnapshotUnitRow> key="unit" title="Đơn vị" render={(_, row) => `${row.unitCode} · ${row.unitName}`} />
        <Table.Column<SnapshotUnitRow> dataIndex="unitKind" title="Loại" render={(kind: UnitKind) => UNIT_KIND_LABELS[kind]} />
        <Table.Column<SnapshotUnitRow> dataIndex="playersCounted" title="Số VĐV tính" align="right" sorter defaultSortOrder={getDefaultSortOrder('playersCounted', sorters)} />
        <Table.Column<SnapshotUnitRow> dataIndex="points" title="Điểm" align="right" sorter defaultSortOrder={getDefaultSortOrder('points', sorters)} />
      </Table>
    </div>
  );
}
