import { Injectable } from '@nestjs/common';
import { currentGameOf, finishedGames, liveGameState } from '@kamito/competition-engine';
import type { PublicLiveScore } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicGameTotals, publicMatchFormat, PUBLIC_FORMAT_SELECT } from '../public-competition/public-live-games.js';
import { publicScope } from '../public-scope/public-scope.js';

/** Public live score of one match for the spectators' short polling: scores only, no ids and no device keys. */
@Injectable()
export class LiveScoreQuery {
  constructor(private readonly prisma: PrismaService) {}

  async live(slug: string, matchNoParam: string): Promise<PublicLiveScore | null> {
    const matchNo = Number(matchNoParam);
    if (!/^\d{1,9}$/.test(matchNoParam) || !Number.isSafeInteger(matchNo)) return null;
    // One snapshot: the nested reads (games, log) must come from the same commit point.
    const m = await this.prisma.$transaction(
      (tx) =>
        tx.match.findFirst({
          where: { ...publicScope.match(slug), matchNo },
          select: {
            matchNo: true,
            status: true,
            games1: true,
            games2: true,
            updatedAt: true,
            event: { select: { liveScoringMode: true } },
            games: { orderBy: { number: 'asc' }, select: { number: true, score1: true, score2: true } },
            points: { orderBy: { seq: 'asc' }, select: { seq: true, gameNo: true, kind: true, side: true, score1: true, score2: true, undoneAt: true, createdAt: true } },
            round: { select: { matchFormat: PUBLIC_FORMAT_SELECT } },
            draw: { select: { matchFormat: PUBLIC_FORMAT_SELECT } },
            subEvent: { select: { teamFormat: true, matchFormat: PUBLIC_FORMAT_SELECT } },
          },
        }),
      { isolationLevel: 'RepeatableRead' },
    );
    // A team tie has no point log and no Game rows: nothing to show live.
    if (!m || m.subEvent.teamFormat !== null) return null;
    const format = publicMatchFormat(m);
    const mode = m.event.liveScoringMode;
    const log = m.points.map(({ undoneAt, createdAt: _createdAt, ...row }) => ({ ...row, undone: undoneAt !== null }));
    const next = mode === 'POINT' && m.status === 'LIVE' ? currentGameOf(finishedGames(m.games, format), format) : null;
    const state = next && liveGameState(log, next.gameNo, format);
    const lastPoint = m.points[m.points.length - 1];
    const updatedAt = lastPoint && lastPoint.createdAt > m.updatedAt ? lastPoint.createdAt : m.updatedAt;
    return {
      matchNo: m.matchNo,
      status: m.status,
      mode,
      ...publicGameTotals(m, format),
      games: m.status === 'LIVE' ? finishedGames(m.games, format).map((g) => ({ number: g.number, score1: g.score1, score2: g.score2 })) : m.games,
      current: next && state ? { gameNo: next.gameNo, score1: state.score1, score2: state.score2 } : null,
      seq: log.reduce((max, e) => Math.max(max, e.seq), 0),
      updatedAt: updatedAt.toISOString(),
    };
  }
}
