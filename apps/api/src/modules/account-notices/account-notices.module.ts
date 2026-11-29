import { Module } from '@nestjs/common';
import { AccountNoticeEnqueueService } from './account-notice-enqueue.service.js';

@Module({ providers: [AccountNoticeEnqueueService], exports: [AccountNoticeEnqueueService] })
export class AccountNoticesModule {}
