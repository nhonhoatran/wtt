import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { saveLineupBody, saveRubberBody, setTieSidesBody } from '@kamito/shared';
import { parseBody } from '../../common/validation/parse-body.js';
import { RequirePermission } from '../access-control/access-decorators.js';
import { RequireStepUp } from '../auth/auth-decorators.js';
import { requireAuthContext } from '../auth/auth-context.js';
import { MatchAmendService } from './match-amend.service.js';
import { MatchFinishService } from './match-finish.service.js';
import { MatchProgressService } from './match-progress.service.js';
import { MatchReopenService } from './match-reopen.service.js';
import { MatchResultService } from './match-result.service.js';
import { amendScoresBody, confirmMatchBody, reopenMatchBody, saveProgressBody, versionedMatchBody } from './match-result-dtos.js';
import type { MatchActor } from './match-write-scope.js';
import { TieLineupService } from './tie-lineup.service.js';
import { TieSidesService } from './tie-sides.service.js';
import { TieRubberService } from './tie-rubber.service.js';

const actorOf = (req: Request): MatchActor => {
  const { id, role } = requireAuthContext(req).user;
  return { id, role };
};

@Controller('admin/matches')
export class AdminMatchResultsController {
  constructor(
    private readonly results: MatchResultService,
    private readonly progress: MatchProgressService,
    private readonly amendments: MatchAmendService,
    private readonly reopens: MatchReopenService,
    private readonly lineups: TieLineupService,
    private readonly rubbers: TieRubberService,
    private readonly tieSides: TieSidesService,
    private readonly finishes: MatchFinishService,
  ) {}

  /** Team tie: one side's line-up (W7). */
  @Put(':id/lineup')
  @RequirePermission('matches', 'update')
  saveLineup(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.lineups.save(id, parseBody(saveLineupBody, body), actorOf(req));
  }

  /** Team tie: the match side that drew A-B-C (sub-events with teamSideByLot). */
  @Put(':id/tie-sides')
  @RequirePermission('matches', 'update')
  setTieSides(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.tieSides.set(id, parseBody(setTieSidesBody, body), actorOf(req));
  }

  /** Team tie: save or confirm rubber `number` (1-based); re-confirming an official rubber needs matches.amend. */
  @Put(':id/rubbers/:number')
  @RequirePermission('matches', 'update')
  saveRubber(@Param('id') id: string, @Param('number') number: string, @Body() body: unknown, @Req() req: Request) {
    return this.rubbers.save(id, Number(number), parseBody(saveRubberBody, body), actorOf(req));
  }

  @Post(':id/start')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  start(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.results.start(id, parseBody(versionedMatchBody, body).expectedVersion, actorOf(req));
  }

  /** "Kết thúc trận": stamps the real end of play (umpire of the match or desk); idempotent, no version bump. */
  @Post(':id/finish')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  finish(@Param('id') id: string, @Req() req: Request) {
    return this.finishes.finish(id, actorOf(req));
  }

  @Delete(':id/finish')
  @RequirePermission('matches', 'update')
  unfinish(@Param('id') id: string, @Req() req: Request) {
    return this.finishes.unfinish(id, actorOf(req));
  }

  @Post(':id/un-start')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  unStart(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.progress.unStart(id, parseBody(versionedMatchBody, body).expectedVersion, actorOf(req));
  }

  @Post(':id/save-progress')
  @HttpCode(200)
  @RequirePermission('matches', 'update')
  saveProgress(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.progress.saveProgress(id, parseBody(saveProgressBody, body), actorOf(req));
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermission('matches', 'confirm')
  confirm(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.results.confirm(id, parseBody(confirmMatchBody, body), actorOf(req));
  }

  @Post(':id/amend-scores')
  @HttpCode(200)
  @RequirePermission('matches', 'amend')
  amendScores(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.amendments.amend(id, parseBody(amendScoresBody, body), actorOf(req));
  }

  @Get(':id/reopen-preview')
  @RequirePermission('matches', 'reopen')
  reopenPreview(@Param('id') id: string) {
    return this.reopens.preview(id);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermission('matches', 'reopen')
  @RequireStepUp()
  reopen(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    return this.reopens.reopen(id, parseBody(reopenMatchBody, body), actorOf(req));
  }
}
