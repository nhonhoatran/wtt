import { Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service.js';
import { isUuid } from '../../common/crud/prisma-list-query.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { matchNotFound, matchStateInvalid } from '../match-results/match-result-errors.js';
import { loadMatchTagContext } from '../match-results/match-tag-context.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import type { SetMatchStreamBody } from './match-stream-dto.js';
import { MatchQueryService } from './match-query.service.js';
import { MATCH_DETAIL_INCLUDE } from './match-result-view.js';

/**
 * Sets or clears the livestream link of one match. Like umpire assignment it never touches Match.version
 * (a link must not raise false score conflicts) and works in every match status. Audit and cache tags only.
 */
@Injectable()
export class MatchStreamService {
  constructor(
    private readonly committed: CommittedWriteRunner,
    private readonly query: MatchQueryService,
    private readonly audit: AuditService,
  ) {}

  set(matchId: string, body: SetMatchStreamBody) {
    const streamUrl = body.streamUrl;
    // A label without a link has nothing to describe.
    const streamLabel = streamUrl === null ? null : (body.streamLabel ?? null);
    if (!isUuid(matchId)) throw matchNotFound();
    return this.committed.run(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ${matchId} FOR UPDATE`;
      const m = await tx.match.findUnique({ where: { id: matchId }, include: MATCH_DETAIL_INCLUDE });
      if (!m) throw matchNotFound();
      if (m.resultType === 'BYE') throw matchStateInvalid('Trận BYE không có link trực tiếp');
      const unchanged = m.streamUrl === streamUrl && m.streamLabel === streamLabel;
      if (!unchanged) {
        await tx.match.update({ where: { id: matchId }, data: { streamUrl, streamLabel } });
        await this.audit.record(
          {
            action: 'match.stream.set',
            entity: 'Match',
            entityId: matchId,
            before: { streamUrl: m.streamUrl, streamLabel: m.streamLabel },
            after: { streamUrl, streamLabel },
          },
          tx,
        );
      }
      const context = unchanged ? null : await loadMatchTagContext(tx, m);
      return {
        data: await this.query.detail(matchId, tx),
        ...(context && { tags: () => CACHE_TAGS['match.stream'](context) }),
      };
    });
  }
}
