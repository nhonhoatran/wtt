import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { setUmpireBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { OfficialsService } from './officials.service.js';
import { UmpireAssignmentService } from './umpire-assignment.service.js';

@Controller('admin')
export class AdminOfficialsController {
  constructor(
    private readonly officials: OfficialsService,
    private readonly assignment: UmpireAssignmentService,
  ) {}

  @Get('officials')
  @RequirePermission('officials', 'list')
  list() {
    return this.officials.list();
  }

  @Put('events/:eventId/sessions/:sessionId/tables/:tableId/umpire')
  @RequirePermission('officials', 'update')
  setTableUmpire(@Param('eventId') eventId: string, @Param('sessionId') sessionId: string, @Param('tableId') tableId: string, @Body() body: unknown) {
    return this.assignment.setTableUmpire(eventId, sessionId, tableId, parseBody(setUmpireBody, body).userId);
  }

  @Put('matches/:id/umpire')
  @RequirePermission('officials', 'update')
  setMatchUmpire(@Param('id') id: string, @Body() body: unknown) {
    return this.assignment.setMatchUmpire(id, parseBody(setUmpireBody, body).userId);
  }
}
