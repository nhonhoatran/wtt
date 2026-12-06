import { Injectable } from '@nestjs/common';
import type { SetTieSidesBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { loadMatchLocked } from './match-lock.js';
import { assertReady } from './match-snapshot.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner } from './match-write-runner.js';
import { assertMayWrite, type MatchActor } from './match-write-scope.js';
import { notATeamTie, tieDecided, tieFormatOf, tieSidesLocked, tieSidesNotEnabled } from './tie-guards.js';

@Injectable()
export class TieSidesService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  /**
   * Records which match side the teams drew for A-B-C (sub-events with `teamSideByLot`). Refused once any line-up
   * row exists: letters already entered would belong to the other side. Results stay relative to match sides.
   */
  set(matchId: string, body: SetTieSidesBody, actor: MatchActor) {
    return this.runner.run('match.saveProgress', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, body.expectedVersion);
      await assertMayWrite(tx, m, actor);
      if (!tieFormatOf(m)) throw notATeamTie();
      if (!m.subEvent.teamSideByLot) throw tieSidesNotEnabled();
      if (m.status === 'OFFICIAL') throw tieDecided();
      assertReady(m);
      if ((await tx.teamTieLineup.count({ where: { matchId } })) > 0) throw tieSidesLocked();

      await tx.match.update({ where: { id: matchId }, data: { teamAbcSide: body.abcSide, version: { increment: 1 } } });
      await this.audit.record(
        {
          action: 'match.tieSides.set',
          entity: 'Match',
          entityId: matchId,
          before: { abcSide: m.teamAbcSide, version: m.version },
          after: { abcSide: body.abcSide, version: m.version + 1 },
        },
        tx,
      );
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [] };
    });
  }
}
