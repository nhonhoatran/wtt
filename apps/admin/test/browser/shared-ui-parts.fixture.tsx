import '@ant-design/v5-patch-for-react-19';
import { App, Form } from 'antd';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuditReasonField } from '../../src/components/audit-reason-field';
import { LoadError } from '../../src/components/load-error';
import { StatusTag } from '../../src/components/status-tag';

const LABELS = { OPEN: 'Chưa đấu', DONE: 'Đã chốt' } as const;
const COLORS = { OPEN: undefined, DONE: 'green' } as const;

function Fixture() {
  const [retries, setRetries] = useState(0);
  const [reason, setReason] = useState('');
  return (
    <App>
      <LoadError title="Không tải được danh sách buổi thi đấu" onRetry={() => setRetries((n) => n + 1)} />
      <LoadError inline type="warning" title="Không tải được số đăng ký" onRetry={() => setRetries((n) => n + 10)} />
      <output aria-label="Số lần thử lại">{retries}</output>
      <StatusTag status="DONE" labels={LABELS} colors={COLORS} />
      <StatusTag status={'NEW' as 'OPEN'} labels={LABELS} colors={COLORS} />
      <Form layout="vertical">
        <AuditReasonField id="reason" value={reason} onChange={setReason} min={10} max={20} serverError={reason === 'rejected' ? 'Lý do bị từ chối' : null} />
      </Form>
    </App>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
