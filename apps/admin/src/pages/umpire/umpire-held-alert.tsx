import { Alert, Button, Flex, Popconfirm } from 'antd';
import { heldText } from './live-point-view';
import styles from './umpire-scoring.module.css';

export interface HeldAlertProps {
  /** Taps waiting on the phone because the match is finished. */
  count: number;
  /** The umpire may cancel the finish (same rule as the "Hủy kết thúc" button). */
  canCancel: boolean;
  busy: boolean;
  /** Cancels the finish; the held taps then go out by themselves in order. */
  onCancelFinish: () => void;
  onDiscard: () => void;
}

/**
 * Takes the row of "Kết thúc trận" / "Hủy kết thúc" while taps are held (that button would do the same as the first action here).
 * "Trận đã được báo kết thúc. Còn N điểm chưa gửi." with the two ways out: send after cancelling the finish, or throw the taps away.
 */
export function HeldAlert({ count, canCancel, busy, onCancelFinish, onDiscard }: HeldAlertProps) {
  return (
    <Alert
      type="warning"
      className={styles.heldAlert}
      message={heldText(count)}
      description={
        <Flex gap="small" wrap className={styles.bannerButtons}>
          {canCancel && (
            <Button type="primary" size="large" loading={busy} onClick={onCancelFinish}>
              Hủy kết thúc và gửi
            </Button>
          )}
          <Popconfirm title={`Bỏ ${count} điểm chưa gửi?`} description="Các điểm này sẽ mất, không khôi phục được." okText={`Bỏ ${count} điểm`} cancelText="Giữ lại" okButtonProps={{ danger: true, size: 'large', style: { minHeight: 48 } }} cancelButtonProps={{ size: 'large', style: { minHeight: 48 } }} onConfirm={onDiscard}>
            <Button size="large" danger disabled={busy}>
              Bỏ {count} điểm
            </Button>
          </Popconfirm>
        </Flex>
      }
    />
  );
}
