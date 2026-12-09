import { useTable } from '@refinedev/antd';
import { CanAccess, getDefaultFilter, useCan } from '@refinedev/core';
import { Card, Table } from 'antd';
import { PageHeader } from '../../components/page-header';
import { CreateButton } from '../../components/crud-page';
import { ListFilterBar } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useCopy } from '../../i18n/define-copy';
import { useListPageSize } from '../../providers/use-list-page-size';
import { EVENT_LIST_COPY } from './event-list-copy';
import { eventListColumns } from './event-list-columns';
import { EventLifecycleTabs } from './event-lifecycle-tabs';
import { yearOptions, type EventRecord } from './event-labels';
import { useCatalogSelect } from './use-catalog-options';
import { useEventLifecycleCounts } from './use-event-lifecycle-counts';

export function EventList() {
  const t = useCopy(EVENT_LIST_COPY);
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const canUpdate = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const { tableProps, searchFormProps, sorters, filters, setFilters, setCurrentPage } = useTable<EventRecord>({
    resource: 'events',
    syncWithLocation: true,
    pagination: { pageSize },
    sorters: { initial: [{ field: 'startDate', order: 'desc' }] },
  });
  const current = (field: string) => getDefaultFilter(field, filters, 'eq') as string | undefined;
  const eventTypes = useCatalogSelect('event-types', { selected: current('eventTypeId') });
  const counts = useEventLifecycleCounts({
    q: current('q'),
    year: current('year'),
    eventTypeId: current('eventTypeId'),
    publishStatus: current('publishStatus'),
  });

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <CanAccess resource="tournaments" action="create">
            <CreateButton>{t.add}</CreateButton>
          </CanAccess>
        }
      />
      <Card size="small" style={{ marginBottom: 16 }}>
        <ListFilterBar
          showActiveChips
          searchForm={searchFormProps.form}
          filters={filters}
          setFilters={setFilters}
          setCurrentPage={setCurrentPage}
          fields={[
            { kind: 'search', field: 'q', placeholder: t.searchPlaceholder },
            { kind: 'select', field: 'year', placeholder: t.year, options: yearOptions() },
            { kind: 'select', field: 'eventTypeId', placeholder: t.eventType, options: eventTypes.options, showSearch: true, onSearch: eventTypes.selectProps.onSearch },
            { kind: 'select', field: 'publishStatus', placeholder: t.publication, options: [{ value: 'DRAFT', label: t.draft }, { value: 'PUBLISHED', label: t.published }] },
          ]}
        />
      </Card>
      <Card>
        <EventLifecycleTabs
          active={current('lifecycle') as EventRecord['lifecycle'] | undefined}
          counts={counts.data}
          onChange={(lifecycle) => {
            setCurrentPage(1);
            setFilters([{ field: 'lifecycle', operator: 'eq', value: lifecycle }], 'merge');
          }}
        />
        <Table {...tableProps} rowKey="id" scroll={tableScroll} columns={eventListColumns(sorters, canUpdate, t)} />
      </Card>
    </>
  );
}
