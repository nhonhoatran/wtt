import { SwapOutlined } from '@ant-design/icons';
import { App, Button, Card, Space, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { UNIT_KIND_LABELS, type PlayerUnitStintView } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import { ConfirmActionButton } from '../../components/confirm-action-button';
import { LoadError } from '../../components/load-error';
import { unitLabel } from '../../components/unit-select';
import { DISPLAY_DATE_FORMAT } from '../events/event-labels';
import { PLAYER_FORM_MAX_WIDTH } from './player-labels';
import { PlayerUnitStintModal } from './player-unit-stint-modal';

const showDate = (date: string) => dayjs(date).format(DISPLAY_DATE_FORMAT);

/** `null` closed, `{ stint: null }` the transfer dialog, `{ stint }` the correction of one row. */
type ModalState = { stint: PlayerUnitStintView | null } | null;

/** The player's unit stints, newest first; its writes go through their own endpoints, not the player form. */
export function PlayerUnitHistorySection({ playerId, readOnly }: { playerId: string; readOnly: boolean }) {
  const { message } = App.useApp();
  const [modal, setModal] = useState<ModalState>(null);
  const stints = useQuery({
    queryKey: ['player-unit-history', playerId],
    queryFn: async () => (await apiFetch<{ data: PlayerUnitStintView[] }>(`/admin/players/${playerId}/units`)).data,
  });

  const remove = async (stint: PlayerUnitStintView) => {
    try {
      await apiFetch(`/admin/players/${playerId}/units/${stint.id}`, { method: 'DELETE' });
      void message.success('Đã xóa dòng lịch sử đơn vị');
      await stints.refetch();
    } catch (error) {
      void message.error(error instanceof ApiError ? error.message : 'Không xóa được dòng lịch sử đơn vị');
    }
  };

  return (
    <Card
      title="Đơn vị thi đấu"
      style={{ maxWidth: PLAYER_FORM_MAX_WIDTH }}
      extra={
        !readOnly && (
          <Button icon={<SwapOutlined />} onClick={() => setModal({ stint: null })}>
            Chuyển đơn vị
          </Button>
        )
      }
    >
      {stints.isError && <LoadError inline title="Không tải được lịch sử đơn vị" onRetry={() => stints.refetch()} />}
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
          ...(readOnly
            ? []
            : [
                {
                  title: 'Thao tác',
                  render: (_: unknown, row: PlayerUnitStintView) => (
                    <Space size="small">
                      <Button size="small" onClick={() => setModal({ stint: row })} aria-label={`Sửa đơn vị ${row.unit.name} từ ${showDate(row.fromDate)}`}>
                        Sửa
                      </Button>
                      <ConfirmActionButton
                        label="Xóa"
                        title={`Xóa dòng ${row.unit.name} từ ${showDate(row.fromDate)}?`}
                        content="Chỉ xóa dòng lịch sử này; các đăng ký đã ghi đơn vị vẫn giữ nguyên."
                        okText="Xóa"
                        danger
                        buttonProps={{ size: 'small', 'aria-label': `Xóa đơn vị ${row.unit.name} từ ${showDate(row.fromDate)}` }}
                        onConfirm={() => remove(row)}
                      />
                    </Space>
                  ),
                },
              ]),
        ]}
      />
      <PlayerUnitStintModal
        playerId={playerId}
        open={modal !== null}
        stint={modal?.stint}
        onClose={() => setModal(null)}
        onSaved={() => stints.refetch()}
      />
    </Card>
  );
}
