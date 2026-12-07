import { formatVnd, type AdminMembershipRow } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Button, Space } from 'antd';
import { useConfirmAction } from '../../components/confirm-action-button';
import type { WaiveTarget } from './membership-waive-modal';
import { useMembershipWrite } from './use-membership-write';

interface Props {
  row: AdminMembershipRow;
  onChanged: () => void;
  onWaive: (target: WaiveTarget) => void;
}

/** Row buttons by status. The API enforces `tournaments.update`; the gate only hides them. */
export function MembershipActions({ row, onChanged, onWaive }: Props) {
  const canUpdate = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const mutation = useMembershipWrite(onChanged);
  const confirm = useConfirmAction();
  if (!canUpdate) return <>—</>;
  const body = { playerId: row.playerId, year: row.year };
  const who = `${row.playerCode} – ${row.fullName}`;
  const ask = (path: 'paid' | 'undo', title: string, okText: string, danger = false) => () =>
    confirm({ title, okText, danger, onConfirm: async () => void (await mutation.run({ path, body })) });

  return (
    <Space size="small" wrap>
      {row.status !== 'PAID' && (
        <Button size="small" type="primary" onClick={ask('paid', `Xác nhận ${who} đã đóng hội phí năm ${row.year}${row.amountVnd ? ` (${formatVnd(row.amountVnd, 'vi')})` : ''}?`, 'Đã nhận tiền')}>
          Đã nhận tiền
        </Button>
      )}
      {row.status !== 'WAIVED' && (
        <Button size="small" onClick={() => onWaive({ title: `Miễn hội phí năm ${row.year}`, subject: who, build: (note) => ({ path: 'waive', body: { ...body, note } }) })}>
          Miễn phí
        </Button>
      )}
      {(row.status === 'PAID' || row.status === 'WAIVED') && (
        <Button size="small" danger onClick={ask('undo', `Hoàn tác hội phí năm ${row.year} của ${who}?`, 'Hoàn tác', true)}>
          Hoàn tác
        </Button>
      )}
    </Space>
  );
}
