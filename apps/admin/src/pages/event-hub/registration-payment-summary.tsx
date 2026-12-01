import { formatVnd, type AdminRegistrationRow } from '@kamito/shared';
import { Descriptions, Tag, Typography } from 'antd';
import { dateTime } from '../../resources/content/content-labels';
import { paymentDueText, paymentTagOf } from './online-registration-labels';
import { RegistrationReceiptPreview } from './registration-receipt-preview';

/** Payment facts of one registration, shown under the names in the decision modal; nothing for a free registration. */
export function RegistrationPaymentSummary({ row }: { row: AdminRegistrationRow }) {
  const { payment } = row;
  if (!payment) return null;
  const tag = paymentTagOf(payment, row.cancelReason);
  const due = paymentDueText(payment, new Date(), dateTime);
  return (
    <Descriptions size="small" bordered column={1}>
      <Descriptions.Item label="Lệ phí">{formatVnd(payment.feeVnd, 'vi')}</Descriptions.Item>
      <Descriptions.Item label="Mã chuyển khoản">
        <Typography.Text code copyable={{ tooltips: ['Sao chép', 'Đã sao chép'] }}>
          {payment.code}
        </Typography.Text>
      </Descriptions.Item>
      <Descriptions.Item label="Thanh toán">{tag ? <Tag color={tag.color}>{tag.label}</Tag> : '—'}</Descriptions.Item>
      <Descriptions.Item label="Hạn">{due.overdue ? <Typography.Text type="warning">{due.text}</Typography.Text> : dateTime(payment.dueAt)}</Descriptions.Item>
      <Descriptions.Item label="Ảnh chuyển khoản">
        {payment.receipt ? <RegistrationReceiptPreview registrationId={row.id} code={payment.code} /> : '—'}
      </Descriptions.Item>
    </Descriptions>
  );
}
