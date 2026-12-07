import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { setTableDelayBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { createSessionBody, updateSessionBody } from './session-dtos.js';
import { SessionTableDelayService } from './session-table-delay.service.js';
import { SessionsService } from './sessions.service.js';

@Controller('admin/events/:eventId/sessions')
export class AdminSessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly delays: SessionTableDelayService,
  ) {}

  @Get()
  @RequirePermission('tournaments', 'list')
  list(@Param('eventId') eventId: string) {
    return this.sessions.list(eventId);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('tournaments', 'create')
  create(@Param('eventId') eventId: string, @Body() body: unknown) {
    return this.sessions.create(eventId, parseBody(createSessionBody, body));
  }

  @Patch(':id')
  @RequirePermission('tournaments', 'update')
  update(@Param('eventId') eventId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.sessions.update(eventId, id, parseBody(updateSessionBody, body));
  }

  /** Desk "trễ +N phút" of one table (forecast only). Gated by matches.amend like the other desk overrides. */
  @Put(':sessionId/tables/:tableId/delay')
  @RequirePermission('matches', 'amend')
  setDelay(@Param('eventId') eventId: string, @Param('sessionId') sessionId: string, @Param('tableId') tableId: string, @Body() body: unknown) {
    return this.delays.set(eventId, sessionId, tableId, parseBody(setTableDelayBody, body));
  }

  @Delete(':id')
  @RequirePermission('tournaments', 'delete')
  remove(@Param('eventId') eventId: string, @Param('id') id: string) {
    return this.sessions.remove(eventId, id);
  }
}
