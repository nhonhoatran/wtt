import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import type { RegistrationPaymentAction } from './online-registration-labels';

const SUCCESS_TEXT: Record<RegistrationPaymentAction, string> = {
  confirm: 'Đã xác nhận nhận tiền',
  unconfirm: 'Đã hủy xác nhận',
  refunded: 'Đã ghi nhận hoàn tiền',
};

interface PaymentCall {
  registrationId: string;
  action: RegistrationPaymentAction;
}

/** "Đã nhận tiền", "Hủy xác nhận" and "Đã hoàn tiền" of the inbox; `onDone` refetches the table and the counts. */
export function useRegistrationPayment(onDone: () => Promise<unknown>) {
  return useApiMutation<PaymentCall, unknown>({
    call: ({ registrationId, action }) => apiFetch(`/admin/registrations/${registrationId}/payment/${action}`, { method: 'POST', body: {} }),
    successText: (_data, { action }) => SUCCESS_TEXT[action],
    onSuccess: onDone,
  });
}
