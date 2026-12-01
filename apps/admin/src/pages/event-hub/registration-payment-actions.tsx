import { formatVnd, type AdminRegistrationRow } from '@kamito/shared';
import { Button, Space } from 'antd';
import { useConfirmAction } from '../../components/confirm-action-button';
import { paymentActionsOf, undoOverdueWarning, type RegistrationPaymentAction } from './online-registration-labels';
import { useRegistrationPayment } from './use-registration-payment';

interface RegistrationPaymentActionsProps {
  row: AdminRegistrationRow;
  /** Refetches the table and the counts. Runs after every write, also a failed one: the row on screen may be stale. */
  onChanged: () => Promise<unknown>;
}

/**
 * Small default buttons, one Space item each. The caller mounts this only for a row with a payment action, so a free row
 * carries no mutation hook. Each dialog repeats the amount and the code so a wrong row is caught; its text is built on click.
 */
export function RegistrationPaymentActions({ row, onChanged }: RegistrationPaymentActionsProps) {
  const { payment } = row;
  const mutation = useRegistrationPayment(onChanged);
  const confirm = useConfirmAction();
  if (!payment) return null;
  const amount = formatVnd(payment.feeVnd, 'vi');
  const actions = paymentActionsOf(row);

  const ask = (action: RegistrationPaymentAction, title: string, okText: string, content?: () => string | undefined) => () =>
    confirm({
      title,
      content: content?.(),
      okText,
      onConfirm: async () => {
        const done = await mutation.run({ registrationId: row.id, action });
        if (done === null) await onChanged().catch(() => undefined);
      },
    });

  return (
    <Space size="small" wrap>
      {actions.includes('confirm') && (
        <Button size="small" onClick={ask('confirm', `Xác nhận đã nhận ${amount} (mã ${payment.code})?`, 'Đã nhận tiền')}>
          Đã nhận tiền
        </Button>
      )}
      {actions.includes('unconfirm') && (
        <Button size="small" onClick={ask('unconfirm', `Hủy xác nhận đã nhận tiền của mã ${payment.code}?`, 'Hủy xác nhận', () => undoOverdueWarning(row, new Date()))}>
          Hủy xác nhận
        </Button>
      )}
      {actions.includes('refunded') && (
        <Button size="small" onClick={ask('refunded', `Ghi nhận đã hoàn ${amount} (mã ${payment.code})?`, 'Đã hoàn tiền')}>
          Đã hoàn tiền
        </Button>
      )}
    </Space>
  );
}
