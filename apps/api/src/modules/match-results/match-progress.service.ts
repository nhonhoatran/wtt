import { Injectable } from '@nestjs/common';
import { validateProgressGames } from '@kamito/competition-engine';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { resolveMatchFormat } from '../matches/match-result-view.js';
import { busyMatchWarnings } from './busy-match-warnings.js';
import type { SaveProgressBody } from './match-result-dtos.js';
import { matchStateInvalid, scoreInvalid } from './match-result-errors.js';
import { loadMatchLocked } from './match-lock.js';
import { assertMayWrite, type MatchActor } from './match-write-scope.js';
import { assertReady, matchSnapshot } from './match-snapshot.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner } from './match-write-runner.js';
import { assertNotTie } from './tie-guards.js';

@Injectable()
export class MatchProgressService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  /** Undo of a mistaken start: back to SCHEDULED; the saved games are dropped but kept in the audit row. */
  unStart(matchId: string, expectedVersion: number, actor: MatchActor) {
    return this.runner.run('match.unStart', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, expectedVersion);
      await assertMayWrite(tx, m, actor);
      assertNotTie(m);
      if (m.status !== 'LIVE') throw matchStateInvalid('Chỉ hủy bắt đầu được trận đang đấu');
      await tx.game.deleteMany({ where: { matchId } });
      await tx.match.update({ where: { id: m.id }, data: { status: 'SCHEDULED', startedAt: null, version: { increment: 1 } } });
      await this.audit.record(
        { action: 'match.unStart', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after: { status: 'SCHEDULED', version: m.version + 1 } },
        tx,
      );
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [] };
    });
  }

  saveProgress(matchId: string, body: SaveProgressBody, actor: MatchActor) {
    return this.runner.run('match.saveProgress', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, body.expectedVersion);
      await assertMayWrite(tx, m, actor);
      assertNotTie(m);
      // The first saved game starts a scheduled match; an empty save never does.
      const autoStart = m.status === 'SCHEDULED' && body.games.length > 0;
      if (m.status !== 'LIVE' && !autoStart) throw matchStateInvalid('Chỉ lưu tạm được trận đang đấu');
      if (autoStart) assertReady(m);
      const issues = validateProgressGames(body.games, resolveMatchFormat(m));
      if (issues.length) throw scoreInvalid(issues);
      const warnings = autoStart ? await busyMatchWarnings(tx, m) : [];

      await tx.game.deleteMany({ where: { matchId } });
      if (body.games.length) {
        await tx.game.createMany({ data: body.games.map((g, i) => ({ matchId, number: i + 1, score1: g.score1, score2: g.score2 })) });
      }
      await tx.match.update({ where: { id: m.id }, data: autoStart ? { status: 'LIVE', startedAt: new Date(), version: { increment: 1 } } : { version: { increment: 1 } } });
      if (autoStart) {
        await this.audit.record(
          { action: 'match.start', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after: { status: 'LIVE', version: m.version + 1, via: 'saveProgress' } },
          tx,
        );
      }
      await this.audit.record(
        { action: 'match.saveProgress', entity: 'Match', entityId: m.id, before: { games: m.games, version: m.version }, after: { games: body.games, version: m.version + 1 } },
        tx,
      );
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [], warnings };
    });
  }
}
