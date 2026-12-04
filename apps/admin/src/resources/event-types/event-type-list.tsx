import { List, useSelect } from '@refinedev/antd';
import { CreateButton } from '../../components/crud-page';
import { Space, Table, Tag } from 'antd';
import { ListFilterBar } from '../../components/list-filter-bar';
import { useCatalogAccess } from '../catalog-common/catalog-access';
import { ACTIVE_FILTER_OPTIONS, actionsColumn, sortColumn, statusColumn, useCatalogTable } from '../catalog-common/catalog-table';
import type { EventTypeRecord } from './event-type-form';
import { useTableScroll } from '../../components/use-table-scroll';

const RESOURCE = 'event-types';

export function EventTypeList() {
  const tableScroll = useTableScroll();
  const { canCreate } = useCatalogAccess();
  const { tableProps, searchFormProps, sorters, filters, setFilters, setCurrentPage } = useCatalogTable<EventTypeRecord>(RESOURCE, { field: 'order', order: 'asc' });
  const { selectProps: tierSelect } = useSelect({
    resource: 'tiers',
    optionLabel: 'name',
    optionValue: 'id',
    onSearch: (text) => [{ field: 'q', operator: 'contains', value: text }],
  });

  return (
    <List title="Hạng giải" headerButtons={canCreate ? <CreateButton resource={RESOURCE}>Thêm hạng giải</CreateButton> : undefined}>
      <ListFilterBar searchForm={searchFormProps.form}
        filters={filters}
        setFilters={setFilters}
        setCurrentPage={setCurrentPage}
        fields={[
          { kind: 'search', field: 'q', placeholder: 'Tìm theo mã hoặc tên' },
          {
            kind: 'select',
            field: 'tierId',
            placeholder: 'Nhóm giải',
            options: (tierSelect.options ?? []).map((option) => ({ value: String(option.value), label: String(option.label) })),
            showSearch: true,
            onSearch: tierSelect.onSearch,
          },
          { kind: 'select', field: 'isActive', placeholder: 'Trạng thái', options: ACTIVE_FILTER_OPTIONS },
        ]}
      />
      <Table {...tableProps} rowKey="id" scroll={tableScroll}>
        {sortColumn<EventTypeRecord>(sorters, 'order', 'Thứ tự')}
        {sortColumn<EventTypeRecord>(sorters, 'code', 'Mã')}
        {sortColumn<EventTypeRecord>(sorters, 'name', 'Tên')}
        <Table.Column<EventTypeRecord>
          key="tier"
          title="Nhóm giải"
          render={(_, eventType) => (
            <Space size="small">
              <Tag color={eventType.tier.colorHex}>{eventType.tier.name}</Tag>
            </Space>
          )}
        />
        {statusColumn<EventTypeRecord>()}
        {actionsColumn<EventTypeRecord>((eventType) => ({ resource: RESOURCE, name: eventType.name }))}
      </Table>
    </List>
  );
}
