import { formatVnd, type AdminMembershipRow } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Button, Space } from 'antd';
import { useConfirmAction } from '../../components/confirm-action-button';
import type { PaidTarget } from './membership-paid-modal';
import type { WaiveTarget } from './membership-waive-modal';
import { useMembershipWrite } from './use-membership-write';

interface Props {
  row: AdminMembershipRow;
  onChanged: () => void;
  onWaive: (target: WaiveTarget) => void;
  onPaid: (target: PaidTarget) => void;
}

/** Row buttons by status: open rows can be marked paid or waived; a decided row only offers "Hoàn tác". The API enforces `tournaments.update`; the gate only hides. */
export function MembershipActions({ row, onChanged, onWaive, onPaid }: Props) {
  const canUpdate = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const mutation = useMembershipWrite(onChanged);
  const confirm = useConfirmAction();
  if (!canUpdate) return <>—</>;
  const body = { playerId: row.playerId, year: row.year };
  const who = `${row.playerCode} – ${row.fullName}`;
  const amountVnd = row.amountVnd ?? row.feeVnd;
  const decided = row.status === 'PAID' || row.status === 'WAIVED';
  const undo = () =>
    confirm({
      title: `Hoàn tác hội phí năm ${row.year} của ${who}${row.paymentCode ? ` (mã ${row.paymentCode})` : ''}?`,
      content: row.amountVnd ? formatVnd(row.amountVnd, 'vi') : undefined,
      okText: 'Hoàn tác',
      danger: true,
      onConfirm: async () => {
        // A refusal can mean the row on screen is stale: refetch either way.
        if ((await mutation.run({ path: 'undo', body })) === null) onChanged();
      },
    });

  return (
    <Space size="small" wrap>
      {!decided && (
        <Button size="small" type="primary" onClick={() => onPaid({ ...body, subject: who, amountVnd, paymentCode: row.paymentCode })}>
          Đã nhận tiền
        </Button>
      )}
      {!decided && (
        <Button size="small" onClick={() => onWaive({ title: `Miễn hội phí năm ${row.year}`, subject: who, build: (note) => ({ path: 'waive', body: { ...body, note } }) })}>
          Miễn phí
        </Button>
      )}
      {decided && (
        <Button size="small" danger onClick={undo}>
          Hoàn tác
        </Button>
      )}
    </Space>
  );
}
