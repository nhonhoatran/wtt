import { Table } from 'antd';
import { playerCodeName } from '../../resources/players/player-labels';
import { useTableScroll } from '../../components/use-table-scroll';

export interface UnitContributorItem {
  playerId: string;
  points: number;
  results: number;
  counted: boolean;
  player: { id: string; code: string; fullName: string } | null;
}

/** Players behind one unit row; the ones outside the unit rule are marked "Không". */
export function SnapshotUnitContributorsTable({ items }: { items: UnitContributorItem[] }) {
  const tableScroll = useTableScroll();
  return (
    <Table<UnitContributorItem> size="small" pagination={false} rowKey="playerId" dataSource={items} scroll={tableScroll}>
      <Table.Column<UnitContributorItem> key="player" title="VĐV" render={(_, item) => (item.player ? playerCodeName(item.player) : '—')} />
      <Table.Column<UnitContributorItem> dataIndex="results" title="Số kết quả" align="right" />
      <Table.Column<UnitContributorItem> dataIndex="points" title="Điểm" align="right" />
      <Table.Column<UnitContributorItem> dataIndex="counted" title="Tính vào tổng" render={(counted: boolean) => (counted ? 'Có' : 'Không')} />
    </Table>
  );
}
