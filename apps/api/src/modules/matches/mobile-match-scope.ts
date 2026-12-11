import type { Prisma } from '@kamito/db';
import { canEnterMatch, matchScopeOf } from '@kamito/shared';
import { isUuid } from '../../common/crud/prisma-list-query.js';
import { matchNotAssigned, matchNotFound } from '../match-results/match-result-errors.js';
import type { MatchActor } from '../match-results/match-write-scope.js';
import { effectiveUmpireId } from '../officials/effective-umpire.js';

/** Mobile does not expose voided/BYE/unpublished-draw matches; assignment follows the existing role policy. */
export async function assertMobileMatchReadable(
  client: Pick<Prisma.TransactionClient, 'match' | 'eventSessionTable' | 'user'>,
  id: string,
  viewer: MatchActor,
): Promise<void> {
  if (!isUuid(id)) throw matchNotFound();
  const row = await client.match.findUnique({
    where: { id },
    select: {
      id: true, status: true, umpireUserId: true, sessionId: true, tableId: true,
      isVoided: true, resultType: true, draw: { select: { status: true } },
    },
  });
  if (!row || row.isVoided || row.resultType === 'BYE' || row.draw.status !== 'PUBLISHED') throw matchNotFound();
  if (matchScopeOf(viewer.role) !== 'all' && !canEnterMatch(viewer.role, viewer.id, await effectiveUmpireId(client, row))) throw matchNotAssigned();
}
