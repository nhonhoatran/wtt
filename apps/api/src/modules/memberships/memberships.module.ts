import { Module } from '@nestjs/common';
import { AdminMembershipsController } from './admin-memberships.controller.js';
import { MembershipsQueryService } from './memberships-query.service.js';
import { MembershipsService } from './memberships.service.js';

@Module({
  controllers: [AdminMembershipsController],
  providers: [MembershipsService, MembershipsQueryService],
})
export class MembershipsModule {}
