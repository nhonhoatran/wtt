import type { ReopenCell } from './match-types';

/** Where the cell sits: a winner cell is a plain "trận #n", a semifinal loser sits in the third-place match. */
const place = (cell: ReopenCell): string => (cell.via === 'LOSER' ? `trận tranh hạng Ba #${cell.matchNo}` : `trận #${cell.matchNo}`);

export const affectedText = (cell: ReopenCell): string => {
  const who = cell.via === 'LOSER' ? `${cell.entryName} (người thua bán kết)` : cell.entryName;
  return cell.effect === 'REVERT_AUTO'
    ? `Sẽ gỡ ${who} khỏi ${place(cell)} (tự động xử thắng, sẽ được hoàn lại)`
    : `Sẽ gỡ ${who} khỏi ${place(cell)} (chưa đấu)`;
};

export const blockingText = (cell: ReopenCell): string => `${place(cell).replace(/^./, (c) => c.toUpperCase())} (${cell.entryName}) đã đấu — sẽ bị xóa kết quả`;
