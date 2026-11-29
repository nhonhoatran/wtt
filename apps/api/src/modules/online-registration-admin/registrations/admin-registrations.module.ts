import { Module } from '@nestjs/common';
import { AccountNoticesModule } from '../../account-notices/account-notices.module.js';
import { EntriesModule } from '../../entries/entries.module.js';
import { AdminRegistrationsController } from './admin-registrations.controller.js';
import { RegistrationApprovalService } from './registration-approval.service.js';
import { RegistrationRejectionService } from './registration-rejection.service.js';
import { RegistrationsQueryService } from './registrations-query.service.js';

@Module({
  imports: [EntriesModule, AccountNoticesModule],
  controllers: [AdminRegistrationsController],
  providers: [RegistrationsQueryService, RegistrationApprovalService, RegistrationRejectionService],
})
export class AdminRegistrationsModule {}
