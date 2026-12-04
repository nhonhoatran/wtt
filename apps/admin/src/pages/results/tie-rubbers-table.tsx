import { EditOutlined, EyeOutlined } from '@ant-design/icons';
import type { RubberView } from '@kamito/shared';
import { Button, Flex, Space, Table, theme, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { matchScoreText, type MatchResultType } from './match-types';
import { RUBBER_STATE_COLORS, RUBBER_STATE_LABELS, rubberOrderText, rubberPlayersText } from './tie-rubber-labels';
import { StatusTag } from '../../components/status-tag';

interface TieRubbersTableProps {
  rubbers: RubberView[];
  names: Record<1 | 2, string>;
  /** Whether this rubber may be scored here now ("Nhập"); others can only be viewed. */
  canEnter: (rubber: RubberView) => boolean;
  onOpen: (number: number) => void;
}

/** Phones get one summary column; the full grid starts at the `sm` breakpoint (as the results list). */
const PHONE: ['xs'] = ['xs'];
const WIDE: ['sm'] = ['sm'];
const NUMBER_COLUMN_WIDTH = 72;
const SCORE_COLUMN_WIDTH = 96;

const scoreOf = (rubber: RubberView) => matchScoreText({ status: 'OFFICIAL', resultType: rubber.resultType as MatchResultType | null, games1: rubber.games1, games2: rubber.games2 });
const stateTag = (rubber: RubberView) => <StatusTag status={rubber.state} labels={RUBBER_STATE_LABELS} colors={RUBBER_STATE_COLORS} />;

/** The row button, written like the results list's: a rubber left unplayed, or not started and not enterable yet, has nothing to show. */
function RubberActions({ rubber, enter, onOpen }: { rubber: RubberView; enter: boolean; onOpen: (number: number) => void }) {
  const { token } = theme.useToken();
  if (rubber.state === 'NOT_PLAYED' || (rubber.state === 'SCHEDULED' && !enter)) return null;
  return (
    <Space size={token.marginXXS} wrap>
      <Button size="small" icon={enter ? <EditOutlined /> : <EyeOutlined />} onClick={() => onOpen(rubber.number)}>
        {enter ? 'Nhập' : 'Xem'}
      </Button>
    </Space>
  );
}

export function TieRubbersTable({ rubbers, names, canEnter, onOpen }: TieRubbersTableProps) {
  const actions = (rubber: RubberView) => <RubberActions rubber={rubber} enter={canEnter(rubber)} onOpen={onOpen} />;
  const columns: ColumnsType<RubberView> = [
    {
      title: 'Trận',
      key: 'summary',
      responsive: PHONE,
      render: (_, rubber) => (
        <Flex vertical gap={2}>
          <Typography.Text type="secondary">{`Trận ${rubber.number} · ${rubberOrderText(rubber)}`}</Typography.Text>
          <Typography.Text>{rubberPlayersText(rubber.side1Players)}</Typography.Text>
          <Typography.Text>{rubberPlayersText(rubber.side2Players)}</Typography.Text>
          <Space size={4} wrap>
            {stateTag(rubber)}
            <Typography.Text strong>{scoreOf(rubber)}</Typography.Text>
          </Space>
          {actions(rubber)}
        </Flex>
      ),
    },
    { title: 'Trận', key: 'number', width: NUMBER_COLUMN_WIDTH, responsive: WIDE, render: (_, rubber) => `Trận ${rubber.number}` },
    { title: 'Thứ tự', key: 'order', responsive: WIDE, render: (_, rubber) => rubberOrderText(rubber) },
    { title: names[1], key: 'side1', responsive: WIDE, render: (_, rubber) => rubberPlayersText(rubber.side1Players) },
    { title: names[2], key: 'side2', responsive: WIDE, render: (_, rubber) => rubberPlayersText(rubber.side2Players) },
    { title: 'Trạng thái', key: 'state', responsive: WIDE, render: (_, rubber) => stateTag(rubber) },
    { title: 'Tỷ số', key: 'score', width: SCORE_COLUMN_WIDTH, responsive: WIDE, render: (_, rubber) => scoreOf(rubber) },
    { title: 'Thao tác', key: 'actions', responsive: WIDE, render: (_, rubber) => actions(rubber) },
  ];
  return <Table<RubberView> rowKey="number" size="small" pagination={false} dataSource={rubbers} columns={columns} />;
}
