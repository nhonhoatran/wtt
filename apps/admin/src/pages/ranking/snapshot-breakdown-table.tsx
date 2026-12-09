import { Table } from 'antd';
import dayjs from 'dayjs';
import { DISPLAY_DATE_FORMAT } from '../../resources/events/event-labels';
import { stageLabelWithCode } from './ranking-stage-labels';
import { useTableScroll } from '../../components/use-table-scroll';

export interface BreakdownItem {
  ledgerId: string;
  eventName: string | null;
  eventTypeCode: string | null;
  stageCode: string | null;
  points: number;
  earnedAt: string;
  expiresAt: string;
  /** ELO items only (09b). */
  matches?: number;
  wins?: number;
  ratingAfter?: number;
}

export type SnapshotMethod = 'PLACEMENT' | 'ELO';

const day = (value: string) => dayjs(value.slice(0, 10)).format(DISPLAY_DATE_FORMAT);

/** The ledger entries that make up one player's points in the snapshot. */
export function SnapshotBreakdownTable({ items, method = 'PLACEMENT' }: { items: BreakdownItem[]; method?: SnapshotMethod }) {
  const tableScroll = useTableScroll();
  if (method === 'ELO') return <EloBreakdownTable items={items} tableScroll={tableScroll} />;
  return (
    <Table<BreakdownItem> size="small" pagination={false} rowKey="ledgerId" dataSource={items} scroll={tableScroll}>
      <Table.Column<BreakdownItem>
        key="event"
        title="Giải"
        render={(_, item) => item.eventName ?? (item.stageCode ? '—' : 'Điểm thủ công')}
      />
      <Table.Column<BreakdownItem> dataIndex="stageCode" title="Vòng" render={(code: string | null) => (code ? stageLabelWithCode(code) : '—')} />
      <Table.Column<BreakdownItem> dataIndex="points" title="Điểm" align="right" />
      <Table.Column<BreakdownItem> key="validity" title="Hiệu lực" render={(_, item) => `${day(item.earnedAt)} → ${day(item.expiresAt)}`} />
    </Table>
  );
}

const signed = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0');

/** One row per event: how the player's rating moved (sign is printed, not only coloured). */
function EloBreakdownTable({ items, tableScroll }: { items: BreakdownItem[]; tableScroll: ReturnType<typeof useTableScroll> }) {
  return (
    <Table<BreakdownItem> size="small" pagination={false} rowKey="ledgerId" dataSource={items} scroll={tableScroll}>
      <Table.Column<BreakdownItem> key="event" title="Giải" render={(_, item) => item.eventName ?? '—'} />
      <Table.Column<BreakdownItem> dataIndex="matches" title="Số trận" align="right" />
      <Table.Column<BreakdownItem> dataIndex="wins" title="Thắng" align="right" />
      <Table.Column<BreakdownItem> dataIndex="points" title="Thay đổi" align="right" render={(points: number) => signed(points)} />
      <Table.Column<BreakdownItem> dataIndex="ratingAfter" title="Điểm sau giải" align="right" />
    </Table>
  );
}
