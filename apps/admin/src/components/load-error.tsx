import { Alert, Button, Result } from 'antd';

interface LoadErrorProps {
  /** What failed to load, e.g. "Không tải được danh sách buổi thi đấu". */
  title: string;
  onRetry: () => unknown;
  /** A compact alert next to the content that did load, instead of replacing the whole area. */
  inline?: boolean;
  /** Inline only: `warning` when the rest of the screen still works. */
  type?: 'error' | 'warning';
}

/** A failed load with a retry button; the same wording and placement on every screen. */
export function LoadError({ title, onRetry, inline = false, type = 'error' }: LoadErrorProps) {
  if (inline) {
    return <Alert type={type} showIcon message={title} action={<Button size="small" onClick={() => void onRetry()}>Thử lại</Button>} />;
  }
  return <Result status="error" title={title} extra={<Button onClick={() => void onRetry()}>Thử lại</Button>} />;
}
