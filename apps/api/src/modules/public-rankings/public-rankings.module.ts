import { Module } from '@nestjs/common';
import { SsrInternalGuard } from '../../common/guards/ssr-internal.guard.js';
import { PublicEventRankingPointsQuery } from './public-event-ranking-points.query.js';
import { PublicRankingsController } from './public-rankings.controller.js';
import { PublicRankingsQuery } from './public-rankings.query.js';
import { PublicUnitRankingsQuery } from './public-unit-rankings.query.js';

@Module({ controllers: [PublicRankingsController], providers: [PublicRankingsQuery, PublicUnitRankingsQuery, PublicEventRankingPointsQuery, SsrInternalGuard] })
export class PublicRankingsModule {}
