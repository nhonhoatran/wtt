import { Body, Controller, Delete, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { assertMobileMatchReadable } from '../matches/mobile-match-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchFinishService } from './match-finish.service.js';
import { MatchProgressService } from './match-progress.service.js';
import { confirmMatchBody, saveProgressBody, versionedMatchBody } from './match-result-dtos.js';
import { MatchResultService } from './match-result.service.js';

@Controller('mobile/umpire/matches')
export class MobileUmpireResultsController {
  constructor(
    private readonly results: MatchResultService,
    private readonly progress: MatchProgressService,
    private readonly finishService: MatchFinishService,
    private readonly prisma: PrismaService,
  ) {}

  @Post(':id/start')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  async start(@Param('id') id: string, @Body() raw: unknown, @Req() req: Request) {
    const actor = await this.actor(id, req);
    return this.results.start(id, parseBody(versionedMatchBody, raw).expectedVersion, actor);
  }

  @Post(':id/save-progress')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  async saveProgress(@Param('id') id: string, @Body() raw: unknown, @Req() req: Request) {
    const actor = await this.actor(id, req);
    return this.progress.saveProgress(id, parseBody(saveProgressBody, raw), actor);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermission('matches', 'confirm')
  async confirm(@Param('id') id: string, @Body() raw: unknown, @Req() req: Request) {
    const actor = await this.actor(id, req);
    return this.results.confirm(id, parseBody(confirmMatchBody, raw), actor);
  }

  @Post(':id/finish')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  async finish(@Param('id') id: string, @Req() req: Request) {
    return this.finishService.finish(id, await this.actor(id, req));
  }

  @Delete(':id/finish')
  @RequirePermission('matches', 'update')
  async unfinish(@Param('id') id: string, @Req() req: Request) {
    return this.finishService.unfinish(id, await this.actor(id, req));
  }

  private async actor(id: string, req: Request) {
    const actor = requireAuthContext(req).user;
    // The write service checks ownership again inside its locked transaction.
    await assertMobileMatchReadable(this.prisma, id, actor);
    return actor;
  }
}
