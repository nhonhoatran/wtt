import { Module } from '@nestjs/common';
import { AdminSessionsController } from './admin-sessions.controller.js';
import { SessionPresetsController } from './session-presets.controller.js';
import { SessionTableDelayService } from './session-table-delay.service.js';
import { SessionsService } from './sessions.service.js';

@Module({
  controllers: [AdminSessionsController, SessionPresetsController],
  providers: [SessionsService, SessionTableDelayService],
})
export class SessionsModule {}
