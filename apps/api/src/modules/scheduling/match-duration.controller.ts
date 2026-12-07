import { Body, Controller, Param, Put } from '@nestjs/common';
import { setMatchDurationBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { MatchDurationService } from './match-duration.service.js';

@Controller('admin/matches')
export class MatchDurationController {
  constructor(private readonly durations: MatchDurationService) {}

  // Planning role like moving a match (tournaments.update), not matches.update: RESULTS_OPERATOR must not move published times.
  @Put(':id/duration')
  @RequirePermission('tournaments', 'update')
  set(@Param('id') id: string, @Body() body: unknown) {
    return this.durations.set(id, parseBody(setMatchDurationBody, body));
  }
}
