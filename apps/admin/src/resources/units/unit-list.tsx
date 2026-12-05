import { List } from '@refinedev/antd';
import { UNIT_KIND_LABELS } from '@kamito/shared';
import { Table } from 'antd';
import { CreateButton } from '../../components/crud-page';
import { ListFilterBar } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useCatalogAccess } from '../catalog-common/catalog-access';
import { ACTIVE_FILTER_OPTIONS, actionsColumn, sortColumn, statusColumn, useCatalogTable } from '../catalog-common/catalog-table';
import { UNIT_KIND_OPTIONS, type UnitRecord } from './unit-form';

const RESOURCE = 'units';

export function UnitList() {
  const tableScroll = useTableScroll();
  const { canCreate } = useCatalogAccess();
  const { tableProps, searchFormProps, sorters, filters, setFilters, setCurrentPage } = useCatalogTable<UnitRecord>(RESOURCE, { field: 'name', order: 'asc' });

  return (
    <List title="Đơn vị (Đoàn/CLB)" headerButtons={canCreate ? <CreateButton resource={RESOURCE}>Thêm đơn vị</CreateButton> : undefined}>
      <ListFilterBar searchForm={searchFormProps.form}
        filters={filters}
        setFilters={setFilters}
        setCurrentPage={setCurrentPage}
        fields={[
          { kind: 'search', field: 'q', placeholder: 'Tìm theo mã hoặc tên' },
          { kind: 'select', field: 'kind', placeholder: 'Loại', options: UNIT_KIND_OPTIONS },
          { kind: 'select', field: 'isActive', placeholder: 'Trạng thái', options: ACTIVE_FILTER_OPTIONS },
        ]}
      />
      <Table {...tableProps} rowKey="id" scroll={tableScroll}>
        {sortColumn<UnitRecord>(sorters, 'code', 'Mã')}
        {sortColumn<UnitRecord>(sorters, 'name', 'Tên')}
        <Table.Column<UnitRecord> key="nameEn" dataIndex="nameEn" title="Tên tiếng Anh" render={(value: string | null) => value ?? '—'} />
        {sortColumn<UnitRecord>(sorters, 'kind', 'Loại', (kind: UnitRecord['kind']) => UNIT_KIND_LABELS[kind])}
        {statusColumn<UnitRecord>()}
        {actionsColumn<UnitRecord>((unit) => ({ resource: RESOURCE, name: unit.name }))}
      </Table>
    </List>
  );
}
