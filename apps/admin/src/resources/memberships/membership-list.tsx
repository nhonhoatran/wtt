import { currentMembershipYear, formatVnd, membershipCodeInText, type AdminMembershipRow } from '@kamito/shared';
import { List, useTable } from '@refinedev/antd';
import { getDefaultFilter } from '@refinedev/core';
import { Alert, Flex, Select, Table, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { SearchInput, ListFilterBar } from '../../components/list-filter-bar';
import { StatusTag } from '../../components/status-tag';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { MembershipActions } from './membership-actions';
import { MembershipBulkBar } from './membership-bulk-bar';
import {
  CODE_SEARCH_PLACEHOLDER,
  codeMissText,
  MEMBERSHIP_PAGE_HINT,
  MEMBERSHIP_STATUS_COLORS,
  MEMBERSHIP_STATUS_LABELS,
  MEMBERSHIP_STATUS_OPTIONS,
  membershipYearOptions,
} from './membership-labels';
import { MembershipPaidModal, type PaidTarget } from './membership-paid-modal';
import { MembershipWaiveModal, type WaiveTarget } from './membership-waive-modal';

type Row = AdminMembershipRow;
const YEAR_SELECT_WIDTH = 140;

export function MembershipList() {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const thisYear = useMemo(() => currentMembershipYear(new Date()), []);
  const [waive, setWaive] = useState<WaiveTarget | null>(null);
  const [paid, setPaid] = useState<PaidTarget | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const { tableProps, searchFormProps, filters, setFilters, setCurrentPage, tableQuery } = useTable<Row>({
    resource: 'memberships',
    syncWithLocation: true,
    pagination: { pageSize },
    filters: { initial: [{ field: 'year', operator: 'eq', value: String(thisYear) }] },
  });
  const current = (field: string) => getDefaultFilter(field, filters, 'eq') as string | undefined;
  const year = Number(current('year') ?? thisYear);
  const code = current('code');
  const refresh = () => void tableQuery.refetch();
  // A selection belongs to the rows it was made on: a new year or filter starts empty.
  const filterKey = JSON.stringify(filters);
  useEffect(() => setSelected([]), [filterKey]);
  const setFilter = (field: string, value: string | undefined) => {
    setCurrentPage(1);
    setFilters([{ field, operator: 'eq', value }], 'merge');
  };
  const empty = (tableProps.dataSource?.length ?? 0) === 0 && !tableQuery.isFetching;

  return (
    <List title="Hội viên">
      <Flex vertical gap="middle">
        <Alert type="info" showIcon message={MEMBERSHIP_PAGE_HINT} />
        <Flex wrap gap="small">
          <Select value={String(year)} options={membershipYearOptions(thisYear)} onChange={(value) => setFilter('year', value)} style={{ width: YEAR_SELECT_WIDTH }} aria-label="Năm hội viên" />
          <SearchInput
            placeholder={CODE_SEARCH_PLACEHOLDER}
            applied={code}
            onSearch={(text) => setFilter('code', text.trim() ? (membershipCodeInText(text) ?? text.trim()) : undefined)}
            compact={false}
          />
        </Flex>
        <ListFilterBar
          searchForm={searchFormProps.form}
          filters={filters}
          setFilters={setFilters}
          setCurrentPage={setCurrentPage}
          fields={[
            { kind: 'search', field: 'q', placeholder: 'Tìm theo tên hoặc mã VĐV' },
            { kind: 'select', field: 'status', placeholder: 'Trạng thái', options: MEMBERSHIP_STATUS_OPTIONS },
          ]}
        />
        {code && empty && <Typography.Text type="secondary" role="status">{codeMissText(code)}</Typography.Text>}
        {/* A code search spans years: a bulk action is for one chosen year, so it is hidden there (row actions use the row's own year). */}
        {!code && <MembershipBulkBar year={year} playerIds={selected} onChanged={refresh} onClear={() => setSelected([])} onWaive={setWaive} />}
        <Table
          {...tableProps}
          rowKey="playerId"
          scroll={tableScroll}
          rowSelection={code ? undefined : { selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]), preserveSelectedRowKeys: true }}
        >
          <Table.Column<Row> dataIndex="playerCode" title="Mã VĐV" />
          <Table.Column<Row> dataIndex="fullName" title="Họ tên" render={(name: string, row) => <Link to={`/players/${row.playerId}/edit`}>{name}</Link>} />
          <Table.Column<Row> dataIndex="year" title="Năm" />
          <Table.Column<Row> dataIndex="status" title="Trạng thái" render={(status: Row['status']) => <StatusTag status={status} labels={MEMBERSHIP_STATUS_LABELS} colors={MEMBERSHIP_STATUS_COLORS} />} />
          <Table.Column<Row> dataIndex="amountVnd" title="Số tiền" render={(amount: number | null) => (amount === null ? '—' : formatVnd(amount, 'vi'))} />
          <Table.Column<Row> dataIndex="paidAt" title="Ngày đóng" render={(at: string | null) => (at ? dayjs(at).format('DD/MM/YYYY') : '—')} />
          <Table.Column<Row> dataIndex="note" title="Ghi chú" render={(note: string | null) => note ?? '—'} />
          <Table.Column<Row> key="actions" title="Thao tác" render={(_, row) => <MembershipActions row={row} onChanged={refresh} onWaive={setWaive} onPaid={setPaid} />} />
        </Table>
      </Flex>
      <MembershipPaidModal target={paid} onClose={() => setPaid(null)} onDone={refresh} />
      <MembershipWaiveModal
        target={waive}
        onClose={() => setWaive(null)}
        onDone={() => {
          refresh();
          setSelected([]);
        }}
      />
    </List>
  );
}
