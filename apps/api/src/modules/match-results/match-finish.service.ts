import { Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { matchStateInvalid } from './match-result-errors.js';
import { loadMatchLocked } from './match-lock.js';
import { assertMayWrite, type MatchActor } from './match-write-scope.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner } from './match-write-runner.js';

/**
 * "Kết thúc trận" / "Hủy kết thúc": stamps or clears `Match.finishedAt`, the real end of play the live forecast starts from (D6).
 * Like umpire assignment it never touches `Match.version` (no false score conflicts) and is idempotent; only a LIVE match can be finished.
 */
@Injectable()
export class MatchFinishService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  finish(matchId: string, actor: MatchActor) {
    return this.write(matchId, actor, true);
  }

  unfinish(matchId: string, actor: MatchActor) {
    return this.write(matchId, actor, false);
  }

  private write(matchId: string, actor: MatchActor, finish: boolean) {
    return this.runner.run('match.finish', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, null);
      await assertMayWrite(tx, m, actor);
      if (m.status !== 'LIVE') throw matchStateInvalid(finish ? 'Chỉ kết thúc được trận đang đấu' : 'Chỉ hủy kết thúc được trận đang đấu');
      if (m.isVoided) throw matchStateInvalid('Trận đã bị hủy kết quả, không kết thúc được');
      if ((m.finishedAt !== null) !== finish) {
        const finishedAt = finish ? new Date() : null;
        await tx.match.update({ where: { id: m.id }, data: { finishedAt } });
        await this.audit.record(
          { action: finish ? 'match.finish' : 'match.unfinish', entity: 'Match', entityId: m.id, before: { finishedAt: m.finishedAt }, after: { finishedAt } },
          tx,
        );
      }
      // The matches queued after it on the table get a new forecast: refresh their pages too.
      const later = m.sessionId && m.tableId ? await tx.match.findMany({ where: { sessionId: m.sessionId, tableId: m.tableId, isVoided: false, status: 'SCHEDULED', orderInSession: { gt: m.orderInSession ?? 0 } }, select: { matchNo: true } }) : [];
      return { context: await loadMatchTagContext(tx, m, later.map((l) => l.matchNo)), rankingSubEventIds: [] };
    });
  }
}
