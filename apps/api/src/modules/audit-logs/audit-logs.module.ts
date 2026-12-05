import { Module } from '@nestjs/common';
import { AdminAuditLogsController } from './admin-audit-logs.controller.js';
import { AuditLogQueryService } from './audit-log-query.service.js';

@Module({ controllers: [AdminAuditLogsController], providers: [AuditLogQueryService] })
export class AuditLogsModule {}
