import type { GameScore } from '@kamito/competition-engine';
import type { MatchDetail, MatchResultType } from './match-types';

export type MatchAction = 'start' | 'un-start' | 'save-progress' | 'confirm' | 'amend-scores' | 'reopen';

export interface MatchWriteBody {
  expectedVersion: number;
  games?: GameScore[];
  resultType?: MatchResultType;
  winnerSide?: 1 | 2;
}

const sameGames = (saved: MatchDetail['games'], sent: readonly GameScore[] = []): boolean =>
  saved.length === sent.length && saved.every((game, index) => game.score1 === sent[index]?.score1 && game.score2 === sent[index]?.score2);

/**
 * After a lost response: does the freshly read match show that this write took effect?
 * The version must have moved past the one the write was based on, and the state must be the one the action produces.
 */
export function writeLanded(action: MatchAction, body: MatchWriteBody, fresh: MatchDetail): boolean {
  if (fresh.version <= body.expectedVersion) return false;
  switch (action) {
    case 'start':
    case 'reopen':
      return fresh.status === 'LIVE';
    case 'save-progress':
      return fresh.status === 'LIVE' && sameGames(fresh.games, body.games);
    case 'confirm':
      return (
        fresh.status === 'OFFICIAL' &&
        fresh.resultType === body.resultType &&
        sameGames(fresh.games, body.games) &&
        (body.winnerSide === undefined || fresh.winnerSide === body.winnerSide)
      );
    case 'amend-scores':
      return fresh.status === 'OFFICIAL' && sameGames(fresh.games, body.games);
    case 'un-start':
      return fresh.status === 'SCHEDULED' && fresh.games.length === 0;
  }
}

/** The saved games are the first games of what is being sent: the earlier part of this very write already landed. */
export function gamesArePrefix(saved: MatchDetail['games'], sent: readonly GameScore[] = []): boolean {
  return saved.length <= sent.length && saved.every((game, index) => game.score1 === sent[index]?.score1 && game.score2 === sent[index]?.score2);
}

/**
 * A save-progress or confirm that hit a version conflict because our own earlier auto-save landed (its response was lost):
 * the match is LIVE at a newer version holding only games we are sending. Safe to send once more on that version.
 */
export function ownSaveLanded(action: MatchAction, body: MatchWriteBody, fresh: MatchDetail): boolean {
  return (action === 'save-progress' || action === 'confirm') && fresh.status === 'LIVE' && fresh.version > body.expectedVersion && fresh.games.length > 0 && gamesArePrefix(fresh.games, body.games);
}
