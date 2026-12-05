import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { playerUnitStintBody, updatePlayerUnitStintBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { PlayerUnitHistoryService } from './player-unit-history.service.js';

@Controller('admin/players/:id/units')
export class PlayerUnitsController {
  constructor(private readonly history: PlayerUnitHistoryService) {}

  @Get()
  @RequirePermission('players', 'read')
  async list(@Param('id') id: string) {
    return { data: await this.history.list(id) };
  }

  @Post()
  @RequirePermission('players', 'update')
  transfer(@Param('id') id: string, @Body() body: unknown) {
    return this.history.transfer(id, parseBody(playerUnitStintBody, body));
  }

  @Patch(':stintId')
  @RequirePermission('players', 'update')
  update(@Param('id') id: string, @Param('stintId') stintId: string, @Body() body: unknown) {
    return this.history.update(id, stintId, parseBody(updatePlayerUnitStintBody, body));
  }

  @Delete(':stintId')
  @RequirePermission('players', 'update')
  remove(@Param('id') id: string, @Param('stintId') stintId: string) {
    return this.history.remove(id, stintId);
  }
}
