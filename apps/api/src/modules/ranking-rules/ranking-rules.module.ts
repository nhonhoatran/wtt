import { Module } from '@nestjs/common';
import { AdminRankingRulesController } from './admin-ranking-rules.controller.js';
import { RankingRulesQueryService } from './ranking-rules-query.service.js';
import { RankingRulesSaveService } from './ranking-rules-save.service.js';

@Module({
  controllers: [AdminRankingRulesController],
  providers: [RankingRulesQueryService, RankingRulesSaveService],
})
export class RankingRulesModule {}
