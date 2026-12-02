/**
 * Text for the conflict panel and the official line. Pure, with the clock passed in (`timeAt`: ISO → "HH:mm" in the
 * event's zone), so node's test runner can load it without app imports.
 */
import type { GameScore } from '@kamito/competition-engine';

export type TimeAt = (iso: string) => string;

interface SavedCopy {
  status: string;
  games: readonly { score1: number; score2: number }[];
  games1: number | null;
  games2: number | null;
  /** The result type in words, for anything but a normal result (walkover, retired, …). */
  resultLabel?: string | null;
  officialAt?: string | null;
  officialBy?: { name: string } | null;
}

const gameText = (game: GameScore) => `${game.score1}–${game.score2}`;
const gamesText = (games: readonly GameScore[]) => games.map(gameText).join(', ');

/** "Chốt lúc 14:05 bởi An"; without a name "Chốt lúc 14:05"; null when the time is unknown. */
export function officialByLine(copy: Pick<SavedCopy, 'officialAt' | 'officialBy'>, timeAt: TimeAt): string | null {
  if (!copy.officialAt) return null;
  return `Chốt lúc ${timeAt(copy.officialAt)}${copy.officialBy ? ` bởi ${copy.officialBy.name}` : ''}`;
}

/** "Bàn T1 · 14:00 · Trọng tài Lan · Thắng 3/5 ván …": the umpire sits right after table and time; no schedule reads "Chưa xếp lịch". */
export function infoLine(parts: { table: string | null; when: string | null; umpire: string | null; rules: string }): string {
  const place = [parts.table, parts.when].filter(Boolean).join(' · ') || 'Chưa xếp lịch';
  return [place, parts.umpire ? `Trọng tài ${parts.umpire}` : null, parts.rules].filter(Boolean).join(' · ');
}

/** "Sửa lúc 15:10 bởi Hà" for the last score amendment; without a name only the time; null when never amended. */
export function amendedByLine(copy: { amendedAt?: string | null; amendedBy?: { name: string } | null }, timeAt: TimeAt): string | null {
  if (!copy.amendedAt) return null;
  return `Sửa lúc ${timeAt(copy.amendedAt)}${copy.amendedBy ? ` bởi ${copy.amendedBy.name}` : ''}`;
}

/** The two lines of the conflict panel: what is saved (and by whom, when) and what this person typed. */
export function conflictLines(saved: SavedCopy, typed: readonly GameScore[], timeAt: TimeAt): { saved: string; typed: string } {
  const list = gamesText(saved.games);
  let savedLine = `Đã lưu tạm: ${list || 'chưa có ván nào'}`;
  if (saved.status === 'OFFICIAL') {
    const who = [saved.officialBy?.name, saved.officialAt ? timeAt(saved.officialAt) : null].filter(Boolean).join(' ');
    const score = `${saved.games1 ?? 0}–${saved.games2 ?? 0}`;
    const head = saved.resultLabel ? `${saved.resultLabel} ${score}` : score;
    savedLine = `Đã lưu: ${head}${list ? ` (${list})` : ''}${who ? ` · ${who}` : ''}`;
  }
  return { saved: savedLine, typed: `Bạn nhập: ${gamesText(typed) || 'chưa có ván nào'}` };
}
