import { Inject, Injectable } from '@nestjs/common';
import { bankAccountFrom, paymentSettings } from '@kamito/shared';
import { hasPrivateStorage } from '@kamito/shared/media';
import { API_ENV } from '../../../common/config/app-config.module.js';
import type { ApiEnv } from '../../../common/config/env-schema.js';
import { AppSettingsService } from '../../settings/app-settings.service.js';
import type { PaymentViewContext } from './registration-payment-view.js';

@Injectable()
export class RegistrationPaymentContextService {
  constructor(
    private readonly settings: AppSettingsService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  /** Read once per request, before any transaction: the current account is always the one shown. */
  async load(): Promise<PaymentViewContext> {
    const [bin, accountNumber, accountName] = await this.settings.getMany([
      paymentSettings.paymentBankBin,
      paymentSettings.paymentBankAccountNumber,
      paymentSettings.paymentBankAccountName,
    ]);
    return { bank: bankAccountFrom(bin, accountNumber, accountName), receiptsEnabled: hasPrivateStorage(this.env) };
  }
}
