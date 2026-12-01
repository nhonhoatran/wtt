import { Module } from '@nestjs/common';
import { EntriesModule } from '../../entries/entries.module.js';
import { PublicAuthModule } from '../../public-auth/public-auth.module.js';
import { PublicRegistrationReceiptsController } from './public-registration-receipts.controller.js';
import { PublicRegistrationsController } from './public-registrations.controller.js';
import { RegistrationCancelService } from './registration-cancel.service.js';
import { RegistrationContextService } from './registration-context.service.js';
import { RegistrationPaymentContextService } from './registration-payment-context.service.js';
import { RegistrationQueryService } from './registration-query.service.js';
import { RegistrationReceiptService } from './registration-receipt.service.js';
import { RegistrationSubmitService } from './registration-submit.service.js';

@Module({
  imports: [PublicAuthModule, EntriesModule],
  controllers: [PublicRegistrationsController, PublicRegistrationReceiptsController],
  providers: [
    RegistrationContextService,
    RegistrationPaymentContextService,
    RegistrationQueryService,
    RegistrationSubmitService,
    RegistrationCancelService,
    RegistrationReceiptService,
  ],
})
export class PublicRegistrationsModule {}
