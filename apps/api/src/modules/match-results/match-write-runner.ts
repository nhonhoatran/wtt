import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { MatchQueryService } from '../matches/match-query.service.js';
import { CACHE_TAGS, type MatchTagContext } from '../revalidation/cache-tags.js';

type Tx = Prisma.TransactionClient;
/** Fixed on purpose (internal reliability knob, not an operational setting): a match write holds draw and group locks, so a stuck transaction must give up well before a client retries. */
export const MATCH_WRITE_TIMEOUT_MS = 30_000;

export type MatchMutation = 'match.start' | 'match.finish' | 'match.unStart' | 'match.saveProgress' | 'match.confirm' | 'match.amend' | 'match.reopen';

export interface WriteOutcome {
  context: MatchTagContext;
  /** Sub-events to flag for ranking recompute; empty when the write cannot change points. */
  rankingSubEventIds: string[];
  /** Extra response fields next to `data`. */
  extra?: object;
  /** Non-blocking hints for the response (codes only). */
  warnings?: string[];
  /** Tags of another mutation than the route's own, decided inside the write (a rubber confirm that decides its tie). */
  mutation?: MatchMutation;
}

/** Runs a locked match write; the response detail is read in the committing transaction, then cache invalidation and ranking recompute are queued after commit. */
@Injectable()
export class MatchWriteRunner {
  constructor(
    private readonly committed: CommittedWriteRunner,
    private readonly query: MatchQueryService,
  ) {}

  run(mutation: MatchMutation, matchId: string, work: (tx: Tx) => Promise<WriteOutcome>) {
    return this.committed.run(
      async (tx) => {
        const outcome = await work(tx);
        return {
          data: await this.query.detail(matchId, tx),
          tags: () => CACHE_TAGS[outcome.mutation ?? mutation](outcome.context),
          rankingSubEventIds: outcome.rankingSubEventIds,
          extra: outcome.extra,
          warnings: outcome.warnings,
        };
      },
      { timeout: MATCH_WRITE_TIMEOUT_MS },
    );
  }
}
