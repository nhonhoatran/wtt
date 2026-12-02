import { useTable } from '@refinedev/antd';
import type { CrudFilters } from '@refinedev/core';
import type { AdminRegistrationRow } from '@kamito/shared';
import { DownloadOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Table } from 'antd';
import { useState } from 'react';
import { apiUrl } from '../../api/api-url';
import { ListFilterBar, type FilterFieldDef } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { OnlineRegistrationDecisionModal } from './online-registration-approve-modal';
import { registrationColumns } from './online-registration-columns';
import { DEFAULT_REGISTRATION_STATUS, PAYMENT_STATE_OPTIONS, REGISTRATION_STATUS_OPTIONS } from './online-registration-labels';
import { REGISTRATIONS_RESOURCE, type RegistrationDecision } from './use-online-registrations';

interface OnlineRegistrationTableProps {
  eventId: string;
  subEventId: string;
  canOverride: boolean;
  /** A transfer code found by the event-wide search: it narrows the table and replaces the default status filter. */
  code?: string;
  /** Some content of the event has a fee: the payment column, filter and code search are worth showing. */
  hasFees: boolean;
  /** Pending counts on the pills change with every decision. */
  onCountsChanged: () => Promise<unknown>;
}

const STATUS_FIELD: FilterFieldDef = { kind: 'select', field: 'status', placeholder: 'Trạng thái', options: REGISTRATION_STATUS_OPTIONS };
const PAYMENT_FIELD: FilterFieldDef = { kind: 'select', field: 'payment', placeholder: 'Thanh toán', options: PAYMENT_STATE_OPTIONS };

interface Pending {
  registration: AdminRegistrationRow;
  decision: RegistrationDecision;
}

const isRefundFilter = (filters: CrudFilters) => filters.some((filter) => 'field' in filter && filter.field === 'payment' && filter.value === 'REFUND_NEEDED');

/** Requests of one content, pending first; decisions open a modal because the visitor-facing note is written there. */
export function OnlineRegistrationTable({ eventId, subEventId, canOverride, code, hasFees, onCountsChanged }: OnlineRegistrationTableProps) {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const [deciding, setDeciding] = useState<Pending | null>(null);
  const { tableProps, searchFormProps, filters, setFilters, setCurrentPage, tableQuery } = useTable<AdminRegistrationRow>({
    resource: REGISTRATIONS_RESOURCE,
    syncWithLocation: false,
    pagination: { pageSize },
    filters: {
      permanent: [
        { field: 'eventId', operator: 'eq', value: eventId },
        { field: 'subEventId', operator: 'eq', value: subEventId },
        ...(code ? [{ field: 'code', operator: 'eq' as const, value: code }] : []),
      ],
      // A found code is looked up whatever its status; otherwise the queue opens on what needs a decision.
      initial: code ? [] : [{ field: 'status', operator: 'eq', value: DEFAULT_REGISTRATION_STATUS }],
    },
  });
  const rows = tableProps.dataSource ?? [];
  const total = typeof tableProps.pagination === 'object' ? (tableProps.pagination.total ?? rows.length) : rows.length;
  const refresh = () => Promise.all([tableQuery.refetch(), onCountsChanged()]);
  // Refund rows are decided (REJECTED / CANCELLED), so the default PENDING status would hide every one of them.
  // Refine keeps the page number when a filter changes: page 2 of another queue would be empty.
  const applyFilters = (next: CrudFilters, behavior?: 'merge' | 'replace') => {
    setCurrentPage(1);
    setFilters(isRefundFilter(next) ? [...next, { field: 'status', operator: 'eq', value: undefined }] : next, behavior);
  };
  // A free event looks as it did before payments; a row that carries a payment keeps the column even if the fee was reset.
  // An applied payment filter keeps its select, so the operator can always take it off.
  const paymentFiltered = filters.some((filter) => 'field' in filter && filter.field === 'payment' && Boolean(filter.value));
  const showPayment = hasFees || paymentFiltered || rows.some((row) => row.payment !== null && row.payment !== undefined);
  const columns = registrationColumns({
    onDecide: (registration, decision) => setDeciding({ registration, decision }),
    onChanged: refresh,
  }, showPayment);

  return (
    <Flex vertical gap="middle">
      <Flex justify="space-between" align="start" wrap gap="small">
        <ListFilterBar searchForm={searchFormProps.form} filters={filters} setFilters={applyFilters} fields={showPayment ? [STATUS_FIELD, PAYMENT_FIELD] : [STATUS_FIELD]} />
        <Button icon={<DownloadOutlined />} href={apiUrl(`/admin/exports/registrations?${new URLSearchParams({ eventId, subEventId })}`)}>
          Xuất Excel
        </Button>
      </Flex>
      <Card title={`Đăng ký trực tuyến · ${total} lượt`} styles={{ body: { padding: 0 } }}>
        <Table<AdminRegistrationRow> {...tableProps} rowKey="id" scroll={tableScroll} size="small" columns={columns} />
      </Card>
      {deciding && (
        <OnlineRegistrationDecisionModal
          key={`${deciding.registration.id}:${deciding.decision}`}
          registration={deciding.registration}
          decision={deciding.decision}
          canOverride={canOverride}
          onClose={() => setDeciding(null)}
          onDone={refresh}
        />
      )}
    </Flex>
  );
}
