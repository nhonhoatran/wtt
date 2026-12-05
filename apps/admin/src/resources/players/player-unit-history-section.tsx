import { SwapOutlined } from '@ant-design/icons';
import { Button, Card, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { PlayerUnitStintView } from '@kamito/shared';
import { UNIT_KIND_LABELS } from '@kamito/shared';
import { apiFetch } from '../../api/http-client';
import { unitLabel } from '../../components/unit-select';
import { DISPLAY_DATE_FORMAT } from '../events/event-labels';
import { PLAYER_FORM_MAX_WIDTH } from './player-labels';
import { PlayerUnitStintModal } from './player-unit-stint-modal';

const showDate = (date: string) => dayjs(date).format(DISPLAY_DATE_FORMAT);

/** The player's unit stints, newest first; the transfer button writes through its own endpoint, not the player form. */
export function PlayerUnitHistorySection({ playerId, readOnly }: { playerId: string; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const stints = useQuery({
    queryKey: ['player-unit-history', playerId],
    queryFn: async () => (await apiFetch<{ data: PlayerUnitStintView[] }>(`/admin/players/${playerId}/units`)).data,
  });

  return (
    <Card
      title="Đơn vị thi đấu"
      style={{ maxWidth: PLAYER_FORM_MAX_WIDTH }}
      extra={
        !readOnly && (
          <Button icon={<SwapOutlined />} onClick={() => setOpen(true)}>
            Chuyển đơn vị
          </Button>
        )
      }
    >
      {stints.isError && <Typography.Text type="danger" role="alert">Không tải được lịch sử đơn vị</Typography.Text>}
      <Table<PlayerUnitStintView>
        size="small"
        rowKey="id"
        pagination={false}
        loading={stints.isLoading}
        dataSource={stints.data ?? []}
        locale={{ emptyText: 'Chưa có đơn vị nào' }}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Đơn vị', render: (_: unknown, row) => unitLabel(row.unit) },
          { title: 'Loại', render: (_: unknown, row) => UNIT_KIND_LABELS[row.unit.kind] },
          { title: 'Từ ngày', dataIndex: 'fromDate', render: showDate },
          { title: 'Đến ngày', dataIndex: 'toDate', render: (date: string | null) => (date ? showDate(date) : <Tag color="green">Hiện tại</Tag>) },
          { title: 'Ghi chú', dataIndex: 'note', render: (note: string | null) => note ?? '—' },
        ]}
      />
      <PlayerUnitStintModal playerId={playerId} open={open} onClose={() => setOpen(false)} onSaved={() => stints.refetch()} />
    </Card>
  );
}
