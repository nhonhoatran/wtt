import { Button, Popconfirm } from 'antd';
import { useMatchFinish } from '../results/use-match-finish';
import styles from './umpire-scoring.module.css';

interface UmpireFinishBarProps {
  match: { id: string; eventId: string };
  /** Live state first (follows a finish made at the desk), the detail query only for an older API. */
  finishedAt?: string | null;
  /** After a finish or undo: reload the live state so the phone sees the new stamp. */
  onDone?: () => void;
  /** Every tap is saved on the server: finishing while taps are held on the phone would stamp the end before the last points land. */
  idle: boolean;
}

/**
 * "Kết thúc trận" / "Hủy kết thúc" on the umpire page of a LIVE match. Its own full-width row under the toolbar so it never changes the
 * toolbar columns; it stays secondary (danger outline) so "Chốt kết quả" is the only primary. Disabled until the queue is empty.
 */
export function UmpireFinishBar({ match, finishedAt, idle, onDone }: UmpireFinishBarProps) {
  const finished = Boolean(finishedAt);
  const { run, busy } = useMatchFinish(match, finished);
  const disabled = !idle || busy;
  const hint = idle ? undefined : 'Gửi hết điểm lên máy chủ rồi mới kết thúc trận được';
  return (
    <div className={styles.finishBar}>
      {finished ? (
        <Button size="large" block loading={busy} disabled={disabled} title={hint} onClick={() => void run().then(onDone)}>
          Hủy kết thúc
        </Button>
      ) : (
        <Popconfirm title="Kết thúc trận này?" description="Bàn sẽ hiện là trống trên trang công khai, kể cả khi chưa chốt kết quả." okText="Kết thúc trận" cancelText="Hủy" disabled={disabled} onConfirm={() => void run().then(onDone)}>
          <Button size="large" block danger loading={busy} disabled={disabled} title={hint}>
            Kết thúc trận
          </Button>
        </Popconfirm>
      )}
    </div>
  );
}
