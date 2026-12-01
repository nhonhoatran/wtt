import { Tag } from 'antd';

/** Green is the confirmed state (entry CONFIRMED, match OFFICIAL); not yet checked in stays the default tag. */
export function PlayerCheckInTag({ present }: { present: boolean }) {
  return <Tag color={present ? 'green' : undefined}>{present ? 'Đã có mặt' : 'Chưa điểm danh'}</Tag>;
}
