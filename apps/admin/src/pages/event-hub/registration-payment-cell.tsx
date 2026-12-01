import { formatVnd, type AdminRegistrationRow } from '@kamito/shared';
import { Flex, Tag, Typography } from 'antd';
import { dateTime } from '../../resources/content/content-labels';
import { paymentDueText, paymentTagOf } from './online-registration-labels';

/** "Thanh toán" column: amount, transfer code, state, deadline and whether a receipt was sent; a dash for a free registration. */
export function RegistrationPaymentCell({ row }: { row: AdminRegistrationRow }) {
  const { payment } = row;
  if (!payment) return <>—</>;
  const tag = paymentTagOf(payment, row.cancelReason);
  const due = paymentDueText(payment, new Date(), dateTime);
  return (
    <Flex vertical>
      <Typography.Text>{formatVnd(payment.feeVnd, 'vi')}</Typography.Text>
      <Typography.Text code copyable={{ tooltips: ['Sao chép', 'Đã sao chép'] }}>
        {payment.code}
      </Typography.Text>
      {tag && (
        <span>
          <Tag color={tag.color}>{tag.label}</Tag>
        </span>
      )}
      <Typography.Text type={due.overdue ? 'warning' : 'secondary'}>{due.text}</Typography.Text>
      {payment.receipt && <Typography.Text type="secondary">Có ảnh chuyển khoản</Typography.Text>}
    </Flex>
  );
}
