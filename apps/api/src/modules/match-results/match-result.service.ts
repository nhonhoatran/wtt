import { Injectable } from '@nestjs/common';
import { validateMatchScore } from '@kamito/competition-engine';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { resolveMatchFormat } from '../matches/match-result-view.js';
import { busyMatchWarnings } from './busy-match-warnings.js';
import type { ConfirmMatchBody } from './match-result-dtos.js';
import { matchStateInvalid, scoreInvalid } from './match-result-errors.js';
import { loadMatchLocked } from './match-lock.js';
import { applyOfficialResult } from './match-official-apply.js';
import { assertMayWrite, assertResultTypeAllowed, assertRetirementPlayed, type MatchActor } from './match-write-scope.js';
import { assertReady, matchSnapshot } from './match-snapshot.js';
import { assertNotTie, assertTieConfirmAllowed } from './tie-guards.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner } from './match-write-runner.js';

@Injectable()
export class MatchResultService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  start(matchId: string, expectedVersion: number, actor: MatchActor) {
    return this.runner.run('match.start', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, expectedVersion);
      await assertMayWrite(tx, m, actor);
      assertNotTie(m);
      if (m.status !== 'SCHEDULED') throw matchStateInvalid('Chỉ bắt đầu được trận chưa đấu');
      assertReady(m);
      const warnings = await busyMatchWarnings(tx, m);
      await tx.match.update({ where: { id: m.id }, data: { status: 'LIVE', startedAt: new Date(), version: { increment: 1 } } });
      await this.audit.record({ action: 'match.start', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after: { status: 'LIVE', version: m.version + 1 } }, tx);
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [], warnings };
    });
  }

  confirm(matchId: string, body: ConfirmMatchBody, actor: MatchActor) {
    return this.runner.run('match.confirm', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, body.expectedVersion);
      await assertMayWrite(tx, m, actor);
      assertResultTypeAllowed(actor.role, body.resultType);
      await assertTieConfirmAllowed(tx, m, body.resultType, body.games);
      if (m.status === 'OFFICIAL') throw matchStateInvalid('Trận đã chốt kết quả');
      assertReady(m);
      if (body.resultType === 'RETIRED') assertRetirementPlayed(actor.role, m, body.games);
      const outcome = validateMatchScore({ games: body.games, format: resolveMatchFormat(m), resultType: body.resultType, winnerSide: body.winnerSide ?? null });
      if (!outcome.valid || !outcome.winnerSide) throw scoreInvalid(outcome.issues);

      await tx.game.deleteMany({ where: { matchId } });
      if (body.games.length) {
        await tx.game.createMany({ data: body.games.map((g, i) => ({ matchId, number: i + 1, score1: g.score1, score2: g.score2 })) });
      }
      const result = { resultType: body.resultType, winnerSide: outcome.winnerSide, games1: outcome.games1, games2: outcome.games2 };
      const advanced = await applyOfficialResult(tx, this.standings, m, result, actor);

      const after = { ...result, status: 'OFFICIAL', games: body.games, version: m.version + 1, advancedMatchNos: advanced.matchNos };
      await this.audit.record({ action: 'match.confirm', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after }, tx);
      return { context: await loadMatchTagContext(tx, m, advanced.matchNos, advanced.entryIds), rankingSubEventIds: [m.subEventId] };
    });
  }
}
