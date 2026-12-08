import { Module } from '@nestjs/common';
import { PublicAuthModule } from '../../public-auth/public-auth.module.js';
import { RegistrationPaymentContextService } from '../registrations/registration-payment-context.service.js';
import { AccountMembershipsService } from './account-memberships.service.js';
import { PublicMembershipsController } from './public-memberships.controller.js';

@Module({
  imports: [PublicAuthModule],
  controllers: [PublicMembershipsController],
  providers: [AccountMembershipsService, RegistrationPaymentContextService],
})
export class PublicMembershipsModule {}
