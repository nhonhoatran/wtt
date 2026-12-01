import { Module } from '@nestjs/common';
import { AccountNoticesModule } from '../../account-notices/account-notices.module.js';
import { EntriesModule } from '../../entries/entries.module.js';
import { PlayersModule } from '../../players/players.module.js';
import { AdminRegistrationPaymentsController } from './admin-registration-payments.controller.js';
import { AdminRegistrationsController } from './admin-registrations.controller.js';
import { RegistrationApprovalService } from './registration-approval.service.js';
import { RegistrationPartnerReviewService } from './registration-partner-review.service.js';
import { RegistrationPaymentService } from './registration-payment.service.js';
import { RegistrationRejectionService } from './registration-rejection.service.js';
import { RegistrationsQueryService } from './registrations-query.service.js';

@Module({
  imports: [EntriesModule, AccountNoticesModule, PlayersModule],
  controllers: [AdminRegistrationsController, AdminRegistrationPaymentsController],
  providers: [RegistrationsQueryService, RegistrationApprovalService, RegistrationRejectionService, RegistrationPartnerReviewService, RegistrationPaymentService],
})
export class AdminRegistrationsModule {}
