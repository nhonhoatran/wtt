import { Body, Controller, Param, Put } from '@nestjs/common';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { setMatchStreamBody } from './match-stream-dto.js';
import { MatchStreamService } from './match-stream.service.js';

@Controller('admin')
export class MatchStreamController {
  constructor(private readonly streams: MatchStreamService) {}

  /** Desk roles (matches.amend) only; umpires cannot set links. */
  @Put('matches/:id/stream')
  @RequirePermission('matches', 'amend')
  set(@Param('id') id: string, @Body() body: unknown) {
    return this.streams.set(id, parseBody(setMatchStreamBody, body));
  }
}
