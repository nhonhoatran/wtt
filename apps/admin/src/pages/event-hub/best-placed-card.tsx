import { Card, Empty, Flex, Table, Typography } from 'antd';
import { useMemo } from 'react';
import { bestPlacedTitle } from './draw-labels';
import type { BestPlacedData, BestPlacedRow } from './best-placed-types';
import type { GroupRecord } from './draw-types';
import type { CompetitorKind } from '../../resources/disciplines/discipline-labels.ts';
import { standingsColumns } from './group-standings-columns';
import { ENTRY_NAME_TITLES } from './sub-event-labels';

interface BestPlacedCardProps {
  data: BestPlacedData;
  groups: GroupRecord[];
  /** Names the entry column (team sub-events have no best-placed seats). */
  kind: CompetitorKind;
}

/** Under the group cards: who is best across the groups for the place right after those who advance. */
export function BestPlacedCard({ data, groups, kind }: BestPlacedCardProps) {
  const names = useMemo(() => new Map(groups.flatMap((group) => group.members.map((member) => [member.entryId, member.entry.displayName] as const))), [groups]);
  // Tags only mean something once every group is done; before that the order can still move.
  const rows = useMemo(() => data.rows.map((row) => (data.final ? row : { ...row, qualified: false, byLot: false })), [data.rows, data.final]);
  const columns = useMemo(
    () => standingsColumns<BestPlacedRow>((row) => names.get(row.entryId) ?? '—', { nameTitle: ENTRY_NAME_TITLES[kind], afterName: [{ title: 'Bảng', render: (_, row) => row.group }] }),
    [names, kind],
  );
  const sizes = new Set(groups.map((group) => group.members.length));

  return (
    <Card size="small" title={bestPlacedTitle(data.place)} extra={<Typography.Text type="secondary">{data.slots} suất đi tiếp</Typography.Text>}>
      <Flex vertical gap="small">
        {!data.final && <Typography.Text type="secondary">Chốt khi mọi bảng đấu xong.</Typography.Text>}
        {rows.length === 0 ? (
          <Empty description="Chưa có xếp hạng" />
        ) : (
          <Table<BestPlacedRow> dataSource={rows} rowKey="entryId" size="small" pagination={false} scroll={{ x: 'max-content' }} columns={columns} />
        )}
        {rows.some((row) => row.byLot) && <Typography.Text type="secondary">Bằng chỉ số, xếp bằng bốc thăm.</Typography.Text>}
        {sizes.size > 1 && <Typography.Text type="secondary">Bảng có số VĐV khác nhau được so theo điểm và tỷ lệ trên mỗi trận.</Typography.Text>}
      </Flex>
    </Card>
  );
}
