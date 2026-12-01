import { bankAccountFrom, paymentSettings } from '@kamito/shared';
import { fieldError } from '../../common/validation/parse-body.js';
import type { AppSettingsService } from '../settings/app-settings.service.js';

/**
 * A fee above 0 is only taken once the receiving bank account is complete, so no registrant is asked to pay into nothing.
 * `current` is the stored fee: re-sending an unchanged fee never fails after the account was removed.
 */
export async function assertFeeAllowed(settings: AppSettingsService, fee: number | undefined, field: string, current = 0): Promise<void> {
  if (!fee || fee === current) return;
  const [bin, accountNumber, accountName] = await settings.getMany([
    paymentSettings.paymentBankBin,
    paymentSettings.paymentBankAccountNumber,
    paymentSettings.paymentBankAccountName,
  ]);
  if (bankAccountFrom(bin, accountNumber, accountName)) return;
  throw fieldError(field, 'Nhập tài khoản nhận tiền ở Cài đặt → Thanh toán trước khi đặt lệ phí', 'PAYMENT_ACCOUNT_MISSING');
}
