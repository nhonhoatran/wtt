import { validateMatchScore, validateProgressGames, type GameScore } from '@kamito/competition-engine';
import type { StaffMatchDetail } from './contracts';

export interface GameRow { score1: string; score2: string }
export interface GameDraft {
  matchId: string;
  version: number;
  serverKey: string;
  baseline: GameRow[];
  rows: GameRow[];
  dirty: boolean;
  needsReload: boolean;
}
export type MobileResultType = 'NORMAL' | 'RETIRED';
export const gameServerKey = (match: StaffMatchDetail) => JSON.stringify([
  match.id, match.version, match.status, match.finishedAt, match.ready, match.canEnter, match.isTie,
  match.side1?.id, match.side1?.displayName, match.side2?.id, match.side2?.displayName,
  match.format ? [match.format.name ?? '', match.format.bestOf, match.format.pointsPerGame, match.format.winBy] : null,
  match.games.map(({ score1, score2 }) => [score1, score2]),
]);
export const gameReviewKey = (match: StaffMatchDetail, games: readonly GameScore[]) =>
  JSON.stringify([gameServerKey(match), games.map(({ score1, score2 }) => [score1, score2])]);

export function makeGameDraft(match: StaffMatchDetail): GameDraft {
  const rows = match.games.map(({ score1, score2 }) => ({ score1: String(score1), score2: String(score2) }));
  return { matchId: match.id, version: match.version, serverKey: gameServerKey(match), baseline: rows,
    rows, dirty: false, needsReload: false };
}
/** Never replace local edits, uncertain writes, or a newer acknowledged version with a poll. */
export function syncGameDraft(draft: GameDraft, match: StaffMatchDetail): GameDraft {
  if (draft.matchId === match.id && (draft.dirty || draft.needsReload || match.version < draft.version)) return draft;
  return draft.serverKey === gameServerKey(match) ? draft : makeGameDraft(match);
}
export function editGameDraft(draft: GameDraft, rows: GameRow[]): GameDraft {
  return { ...draft, rows, dirty: JSON.stringify(rows) !== JSON.stringify(draft.baseline) };
}
export function parseGameRows(rows: readonly GameRow[]): GameScore[] | null {
  if (!rows.every((row) => [row.score1, row.score2].every((value) => /^\d{1,3}$/.test(value)))) return null;
  return rows.map(({ score1, score2 }) => ({ score1: Number(score1), score2: Number(score2) }));
}
export function validProgress(rows: readonly GameRow[], match: StaffMatchDetail): GameScore[] | null {
  const games = parseGameRows(rows);
  return games && match.format && !validateProgressGames(games, match.format).length ? games : null;
}
export function confirmationBody(match: StaffMatchDetail, games: readonly GameScore[],
  resultType: MobileResultType, winnerSide: 1 | 2 | null) {
  if (!match.format || match.status !== 'LIVE' || !match.finishedAt || !match.ready || !match.canEnter || match.isTie) return null;
  if (games.some((game) => [game.score1, game.score2].some((score) => !Number.isInteger(score) || score < 0 || score > 999))) return null;
  if (resultType === 'RETIRED' && !games.some((game) => game.score1 + game.score2 > 0)) return null;
  const outcome = validateMatchScore({ games, format: match.format, resultType, winnerSide });
  return outcome.valid && outcome.winnerSide ? {
    expectedVersion: match.version, games: [...games], resultType, winnerSide: outcome.winnerSide,
  } : null;
}
