import { EditOutlined, EyeOutlined } from '@ant-design/icons';
import { Button, Flex, Space, Tag, theme, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReactNode } from 'react';
import { roundTitle } from '../event-hub/draw-labels';
import { timeInZone } from '../event-hub/schedule-types';
import { matchTableLabel } from '../event-hub/table-display-name';
import { MatchStartButton } from './match-start-button';
import { isOpenMatch, matchScoreText, MATCH_STATUS_COLORS, MATCH_STATUS_LABELS, sideName, type MatchListItem } from './match-types';
import { StatusTag } from '../../components/status-tag';

const NO_VALUE = '—';
const MATCH_NO_COLUMN_WIDTH = 64;
const TABLE_COLUMN_WIDTH = 80;
const TIME_COLUMN_WIDTH = 80;
const SCORE_COLUMN_WIDTH = 96;
const ACTIONS_COLUMN_WIDTH = 168;
/** Phones get one summary column; the full grid starts at the `sm` breakpoint. */
const PHONE: ['xs'] = ['xs'];
const WIDE: ['sm'] = ['sm'];

const tableOf = (row: MatchListItem) => row.tableName ?? row.tableCode ?? NO_VALUE;
const tableLineOf = (row: MatchListItem) => matchTableLabel(row) ?? NO_VALUE;
const timeOf = (row: MatchListItem, timeZone: string) => (row.scheduledAt ? timeInZone(row.scheduledAt, timeZone) : NO_VALUE);
const roundOf = (row: MatchListItem) => `${roundTitle(row.roundCode, row.roundNumber)}${row.groupCode ? ` · Bảng ${row.groupCode}` : ''}`;

function statusTags(row: MatchListItem, nextId: string | undefined): ReactNode {
  return (
    <>
      <StatusTag status={row.status} labels={MATCH_STATUS_LABELS} colors={MATCH_STATUS_COLORS} />
      {row.id === nextId && isOpenMatch(row) && <Tag color="gold">Trận kế tiếp</Tag>}
    </>
  );
}

/** Row buttons; the row itself also opens the drawer, so clicks and Enter stay on the buttons. */
function RowActions({ row, onOpen }: { row: MatchListItem; onOpen?: (id: string) => void }) {
  const { token } = theme.useToken();
  const view = row.status === 'OFFICIAL' || !row.ready;
  return (
    <Space size={token.marginXXS} wrap onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <MatchStartButton row={row} />
      {onOpen && (
        <Button size="small" icon={view ? <EyeOutlined /> : <EditOutlined />} onClick={() => onOpen(row.id)}>
          {view ? 'Xem' : 'Nhập'}
        </Button>
      )}
    </Space>
  );
}

export function resultsColumns(timeZone: string, nextId: string | undefined, onOpen?: (id: string) => void): ColumnsType<MatchListItem> {
  return [
    {
      title: 'Trận',
      key: 'summary',
      responsive: PHONE,
      render: (_, row) => (
        <Flex vertical gap={2}>
          <Typography.Text type="secondary">
            #{row.matchNo} · {row.tableId || row.scheduledAt ? `${tableLineOf(row)} · ${timeOf(row, timeZone)}` : 'Chưa xếp lịch'}
          </Typography.Text>
          <Typography.Text>{sideName(row.side1)}</Typography.Text>
          <Typography.Text>{sideName(row.side2)}</Typography.Text>
          <Space size={4} wrap>
            {statusTags(row, nextId)}
            <Typography.Text strong>{matchScoreText(row)}</Typography.Text>
          </Space>
          <Typography.Text type="secondary">
            {row.subEventName ?? row.subEventCode} · {roundOf(row)}
          </Typography.Text>
          <RowActions row={row} onOpen={onOpen} />
        </Flex>
      ),
    },
    { title: '#', dataIndex: 'matchNo', width: MATCH_NO_COLUMN_WIDTH, responsive: WIDE },
    { title: 'Bàn', width: TABLE_COLUMN_WIDTH, responsive: WIDE, render: (_, row) => tableOf(row) },
    { title: 'Giờ', width: TIME_COLUMN_WIDTH, responsive: WIDE, render: (_, row) => timeOf(row, timeZone) },
    { title: 'Nội dung', responsive: WIDE, render: (_, row) => row.subEventName ?? row.subEventCode },
    { title: 'Vòng', responsive: WIDE, render: (_, row) => roundOf(row) },
    { title: 'Bên 1', responsive: WIDE, render: (_, row) => sideName(row.side1) },
    { title: 'Bên 2', responsive: WIDE, render: (_, row) => sideName(row.side2) },
    { title: 'Trạng thái', responsive: WIDE, render: (_, row) => statusTags(row, nextId) },
    { title: 'Tỷ số', width: SCORE_COLUMN_WIDTH, responsive: WIDE, render: (_, row) => matchScoreText(row) },
    { title: 'Thao tác', key: 'actions', width: ACTIONS_COLUMN_WIDTH, responsive: WIDE, render: (_, row) => <RowActions row={row} onOpen={onOpen} /> },
  ];
}
