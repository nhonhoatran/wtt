import { MEMBERSHIP_BULK_MAX } from '@kamito/shared';
import { Button, Flex, Typography } from 'antd';
import { useConfirmAction } from '../../components/confirm-action-button';
import { BULK_LIMIT_TEXT } from './membership-labels';
import type { WaiveTarget } from './membership-waive-modal';
import { useMembershipWrite } from './use-membership-write';

interface Props {
  year: number;
  playerIds: string[];
  onChanged: () => void;
  onClear: () => void;
  onWaive: (target: WaiveTarget) => void;
}

/** Appears above the table while rows are selected; "Miễn phí" asks for one shared reason. */
export function MembershipBulkBar({ year, playerIds, onChanged, onClear, onWaive }: Props) {
  const mutation = useMembershipWrite(() => {
    onChanged();
    onClear();
  });
  const confirm = useConfirmAction();
  if (playerIds.length === 0) return null;
  const count = playerIds.length;
  const tooMany = count > MEMBERSHIP_BULK_MAX;
  return (
    <Flex wrap gap="small" align="center">
      <Typography.Text>{`Đã chọn ${count} VĐV`}</Typography.Text>
      <Button
        type="primary"
        disabled={tooMany}
        onClick={() =>
          confirm({
            title: `Ghi nhận ${count} VĐV đã đóng hội phí năm ${year}?`,
            okText: 'Đã nhận tiền',
            onConfirm: async () => void (await mutation.run({ path: 'bulk', body: { year, action: 'PAID', playerIds } })),
          })
        }
      >{`Đã nhận tiền (${count})`}</Button>
      <Button
        disabled={tooMany}
        onClick={() => onWaive({ title: `Miễn hội phí năm ${year} cho ${count} VĐV`, subject: `${count} VĐV đã chọn`, build: (note) => ({ path: 'bulk', body: { year, action: 'WAIVED', playerIds, note } }) })}
      >{`Miễn phí (${count})`}</Button>
      <Button onClick={onClear}>Bỏ chọn</Button>
      <Typography.Text type={tooMany ? 'danger' : 'secondary'}>{BULK_LIMIT_TEXT}</Typography.Text>
    </Flex>
  );
}
