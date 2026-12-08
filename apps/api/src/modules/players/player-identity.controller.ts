import { Body, Controller, Header, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { RequireStepUp } from '../auth/auth-decorators.js';
import { setIdentityBody } from './player-dtos.js';
import { PlayerIdentityService } from './player-identity.service.js';

@Controller('admin/players/:id/identity')
export class PlayerIdentityController {
  constructor(private readonly identity: PlayerIdentityService) {}

  @Put()
  @RequirePermission('players', 'update')
  @Header('Cache-Control', 'private, no-store')
  set(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.identity.set(id, parseBody(setIdentityBody, body).cccd, requireAuthContext(req).user.id);
  }

  @Post('reveal')
  @HttpCode(200)
  @RequirePermission('players', 'viewIdentity')
  @RequireStepUp()
  @Header('Cache-Control', 'private, no-store')
  reveal(@Param('id') id: string) {
    return this.identity.reveal(id);
  }
}
