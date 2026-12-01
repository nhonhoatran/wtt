import { Module } from '@nestjs/common';
import { AdminEventPlayersController } from './admin-event-players.controller.js';
import { EventCheckInService } from './event-check-in.service.js';
import { EventPlayerOverviewQuery } from './event-player-overview.query.js';
import { EventPlayerSearchQuery } from './event-player-search.query.js';

@Module({
  controllers: [AdminEventPlayersController],
  providers: [EventPlayerSearchQuery, EventPlayerOverviewQuery, EventCheckInService],
})
export class EventPlayersModule {}
