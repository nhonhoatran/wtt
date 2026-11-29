import { useTable } from '@refinedev/antd';
import type { AdminRegistrationRow } from '@kamito/shared';
import { Button, Card, Flex, Space, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Link } from 'react-router';
import { ListFilterBar, type FilterFieldDef } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { dateTime } from '../../resources/content/content-labels';
import { OnlineRegistrationDecisionModal } from './online-registration-approve-modal';
import {
  DEFAULT_REGISTRATION_STATUS,
  DRAW_LOCKED_TOOLTIP,
  REGISTRATION_STATUS_COLORS,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUS_OPTIONS,
  registrationFlagColor,
  registrationFlagLabel,
  type OnlineRegistrationStatus,
} from './online-registration-labels';
import { REGISTRATIONS_RESOURCE, type RegistrationDecision } from './use-online-registrations';

interface OnlineRegistrationTableProps {
  eventId: string;
  subEventId: string;
  canOverride: boolean;
  /** Pending counts on the pills change with every decision. */
  onCountsChanged: () => Promise<unknown>;
}

const FILTER_FIELDS: FilterFieldDef[] = [{ kind: 'select', field: 'status', placeholder: 'Trạng thái', options: REGISTRATION_STATUS_OPTIONS }];

interface Pending {
  registration: AdminRegistrationRow;
  decision: RegistrationDecision;
}

function columns(onDecide: (pending: Pending) => void): ColumnsType<AdminRegistrationRow> {
  return [
    {
      key: 'players',
      title: 'VĐV',
      render: (_, row) => (
        <Flex vertical>
          {row.players.map((player) => (
            <Flex key={player.id} vertical>
              <Link to={`/players/${player.id}/edit`}>{player.fullName}</Link>
              <Typography.Text type="secondary">{[player.code, player.birthYear].filter(Boolean).join(' · ')}</Typography.Text>
            </Flex>
          ))}
        </Flex>
      ),
    },
    {
      key: 'registrant',
      title: 'Người đăng ký',
      render: (_, row) => (
        <Flex vertical>
          <Typography.Text>{row.registrant.name}</Typography.Text>
          <Typography.Text type="secondary">{row.registrant.email}</Typography.Text>
        </Flex>
      ),
    },
    {
      key: 'flags',
      title: 'Lưu ý',
      render: (_, row) =>
        row.flags.length === 0 ? (
          '—'
        ) : (
          <Space size="small" wrap>
            {row.flags.map((flag) => (
              <Tag key={`${flag.code}:${flag.playerId ?? ''}`} color={registrationFlagColor(flag.code)}>
                {registrationFlagLabel(flag.code)}
              </Tag>
            ))}
          </Space>
        ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (_, row) => (
        <Flex vertical>
          <span>
            <Tag color={REGISTRATION_STATUS_COLORS[row.status as OnlineRegistrationStatus]}>{REGISTRATION_STATUS_LABELS[row.status as OnlineRegistrationStatus] ?? row.status}</Tag>
          </span>
          <Typography.Text type="secondary">{dateTime(row.reviewedAt ?? row.createdAt)}</Typography.Text>
        </Flex>
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      render: (_, row) =>
        row.status === 'PENDING' ? (
          <Space size="small" wrap>
            <Tooltip title={row.drawLocked ? DRAW_LOCKED_TOOLTIP : undefined}>
              <Button size="small" type="primary" disabled={row.drawLocked} onClick={() => onDecide({ registration: row, decision: 'approve' })}>
                Duyệt
              </Button>
            </Tooltip>
            <Button size="small" danger onClick={() => onDecide({ registration: row, decision: 'reject' })}>
              Từ chối
            </Button>
          </Space>
        ) : (
          (row.note ?? '—')
        ),
    },
  ];
}

/** Requests of one content, pending first; decisions open a modal because the visitor-facing note is written there. */
export function OnlineRegistrationTable({ eventId, subEventId, canOverride, onCountsChanged }: OnlineRegistrationTableProps) {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const [deciding, setDeciding] = useState<Pending | null>(null);
  const { tableProps, searchFormProps, filters, setFilters, tableQuery } = useTable<AdminRegistrationRow>({
    resource: REGISTRATIONS_RESOURCE,
    syncWithLocation: false,
    pagination: { pageSize },
    filters: {
      permanent: [
        { field: 'eventId', operator: 'eq', value: eventId },
        { field: 'subEventId', operator: 'eq', value: subEventId },
      ],
      initial: [{ field: 'status', operator: 'eq', value: DEFAULT_REGISTRATION_STATUS }],
    },
  });
  const rows = tableProps.dataSource ?? [];
  const total = typeof tableProps.pagination === 'object' ? (tableProps.pagination.total ?? rows.length) : rows.length;

  return (
    <Flex vertical gap="middle">
      <Flex justify="space-between" align="start" wrap gap="small">
        <ListFilterBar searchForm={searchFormProps.form} filters={filters} setFilters={setFilters} fields={FILTER_FIELDS} />
      </Flex>
      <Card title={`Đăng ký trực tuyến · ${total} lượt`} styles={{ body: { padding: 0 } }}>
        <Table<AdminRegistrationRow> {...tableProps} rowKey="id" scroll={tableScroll} size="small" columns={columns(setDeciding)} />
      </Card>
      {deciding && (
        <OnlineRegistrationDecisionModal
          key={`${deciding.registration.id}:${deciding.decision}`}
          registration={deciding.registration}
          decision={deciding.decision}
          canOverride={canOverride}
          onClose={() => setDeciding(null)}
          onDone={() => Promise.all([tableQuery.refetch(), onCountsChanged()])}
        />
      )}
    </Flex>
  );
}
