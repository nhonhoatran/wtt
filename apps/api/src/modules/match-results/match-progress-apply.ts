import type { GameScore } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import type { AuditService } from '../../common/audit/audit.service.js';
import { resolveMatchFormat, type MatchDetailRow } from '../matches/match-result-view.js';
import { finishedAtChange } from './match-play-end.js';
import { matchSnapshot } from './match-snapshot.js';

type Tx = Prisma.TransactionClient;

export interface ProgressWriteOptions {
  /** The write starts a SCHEDULED match: status LIVE, startedAt, and a `match.start` audit row. */
  autoStart: boolean;
  /** Where the write came from; recorded in the audit rows. */
  via: 'saveProgress' | 'points';
}

/**
 * The write behind save-progress: replaces every Game row of the match, bumps the version once and audits it.
 * Shared by the desk route and the point log (a finished game); the caller has locked the match and checked scope and score.
 */
export async function applyProgressGames(tx: Tx, audit: AuditService, m: MatchDetailRow, games: readonly GameScore[], { autoStart, via }: ProgressWriteOptions): Promise<{ finishedAt?: Date | null }> {
  await tx.game.deleteMany({ where: { matchId: m.id } });
  if (games.length) {
    await tx.game.createMany({ data: games.map((g, i) => ({ matchId: m.id, number: i + 1, score1: g.score1, score2: g.score2 })) });
  }
  const now = new Date();
  // The deciding game stamps the real end of play for the live forecast (a take-back clears it).
  const finished = finishedAtChange(m.finishedAt, m.games, games, resolveMatchFormat(m), now);
  await tx.match.update({ where: { id: m.id }, data: { ...(autoStart && { status: 'LIVE' as const, startedAt: now }), ...finished, version: { increment: 1 } } });
  if (autoStart) {
    await audit.record({ action: 'match.start', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after: { status: 'LIVE', version: m.version + 1, via } }, tx);
  }
  await audit.record(
    {
      action: 'match.saveProgress',
      entity: 'Match',
      entityId: m.id,
      before: { games: m.games, version: m.version },
      after: { games, version: m.version + 1, ...(via === 'points' && { via }) },
    },
    tx,
  );
  return finished;
}

/** A first point opens a SCHEDULED match: LIVE, startedAt, one version bump, `match.start` audit with `via: 'points'`. */
export async function startMatchByPoints(tx: Tx, audit: AuditService, m: MatchDetailRow): Promise<void> {
  await tx.match.update({ where: { id: m.id }, data: { status: 'LIVE', startedAt: new Date(), version: { increment: 1 } } });
  await audit.record({ action: 'match.start', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after: { status: 'LIVE', version: m.version + 1, via: 'points' } }, tx);
}
