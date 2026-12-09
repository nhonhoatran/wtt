import { EditOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Empty, Flex, Result, Table, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { useCopy } from '../../i18n/define-copy';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { roundTitle } from '../event-hub/draw-labels';
import { tableDisplayName } from '../event-hub/table-display-name';
import { pendingMatchesKey, type PendingMatchesPage, type PendingMatchRow } from './dashboard-types';
import { matchTimeText, PENDING_STATUS_COLORS, PENDING_STATUS_LABELS, pendingMatchStatus, resultsLink } from './pending-match-status';
import { StatusTag } from '../../components/status-tag';
import { DASHBOARD_COPY } from './dashboard-copy';

export function PendingMatchesTable({ showEvent }: { showEvent: boolean }) {
  const t = useCopy(DASHBOARD_COPY);
  const side = (entry: PendingMatchRow['side1']) => entry?.displayName ?? t.tbd;
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch, dataUpdatedAt } = useQuery({
    queryKey: pendingMatchesKey(page, pageSize),
    queryFn: () => apiFetch<PendingMatchesPage>(`/admin/dashboard/pending-matches?page=${page}${pageSize ? `&pageSize=${pageSize}` : ''}`),
    placeholderData: (previous) => previous,
    refetchOnWindowFocus: true,
  });
  const emptyPage = data !== undefined && data.data.length === 0 && page > 1;
  useEffect(() => {
    if (emptyPage) setPage(1);
  }, [emptyPage]);
  const nowMs = dataUpdatedAt || Date.now();

  return (
    <Card title={<Flex align="center" gap="small">{t.pendingTitle} {data && <Tag color="gold">{t.matchCount(data.total)}</Tag>}</Flex>} styles={{ body: { padding: 0 } }}>
      {isError ? (
        <Result status="warning" title={t.pendingFailed} extra={<Button onClick={() => refetch()}>{t.retry}</Button>} />
      ) : (
        <Table<PendingMatchRow>
          rowKey="id"
          size="middle"
          loading={isLoading}
          dataSource={data?.data ?? []}
          scroll={tableScroll}
          locale={{ emptyText: <Empty description={<>{t.pendingEmpty}<Link to="/events">{t.pendingEmptyLink}</Link>{t.pendingEmptyEnd}</>} /> }}
          pagination={{ current: page, pageSize: data?.pageSize ?? pageSize ?? 20, total: data?.total ?? 0, showSizeChanger: false, hideOnSinglePage: true, onChange: setPage }}
          columns={[
            {
              key: 'when',
              title: t.colWhen,
              render: (_, row) => (
                <Flex vertical>
                  <Typography.Text strong>{matchTimeText(row.scheduledAt, row.timezone)}</Typography.Text>
                  <Typography.Text type="secondary">{(row.table && tableDisplayName(row.table)) || t.noTable}</Typography.Text>
                </Flex>
              ),
            },
            {
              key: 'round',
              title: t.colRound,
              render: (_: unknown, row: PendingMatchRow) => (
                <Flex vertical>
                  <Typography.Text>{row.subEvent.name} · {roundTitle(row.round.code, row.round.number)}</Typography.Text>
                  {showEvent && <Typography.Text type="secondary">{row.eventName}</Typography.Text>}
                </Flex>
              ),
            },
            {
              key: 'sides',
              title: t.colSides,
              render: (_, row) => (
                <Flex vertical>
                  <Typography.Text>{side(row.side1)}</Typography.Text>
                  <Typography.Text type="secondary">{side(row.side2)}</Typography.Text>
                </Flex>
              ),
            },
            {
              key: 'status',
              title: t.colStatus,
              render: (_, row) => {
                const status = pendingMatchStatus(row, nowMs);
                return <StatusTag status={status} labels={t.statusLabels as typeof PENDING_STATUS_LABELS} colors={PENDING_STATUS_COLORS} />;
              },
            },
            {
              key: 'action',
              title: t.colAction,
              render: (_, row) => <Link to={resultsLink(row)}><Button size="small" icon={<EditOutlined />}>{t.enter}</Button></Link>,
            },
          ]}
        />
      )}
    </Card>
  );
}
