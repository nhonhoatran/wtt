import { Alert, Button } from 'antd';

interface MatchRemoteChangeAlertProps {
  onReload: () => void;
}

/** Another device saved this match while a draft is being typed here; the draft is kept until the person chooses. */
export function MatchRemoteChangeAlert({ onReload }: MatchRemoteChangeAlertProps) {
  return (
    <Alert
      type="warning"
      showIcon
      message="Trận đã đổi trên máy khác"
      description="Bấm Tải lại để xem bản đã lưu; tỷ số đang nhập sẽ bị thay."
      action={
        <Button size="small" onClick={onReload}>
          Tải lại
        </Button>
      }
    />
  );
}
