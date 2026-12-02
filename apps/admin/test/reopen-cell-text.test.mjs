import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affectedText, blockingText } from '../src/pages/results/reopen-cell-text.ts';

const cell = (over) => ({ matchId: 'm', matchNo: 7, side: 1, entryId: 'e', entryName: 'An Nguyễn', status: 'SCHEDULED', effect: 'CLEAR_SIDE', via: 'ADVANCE', ...over });

test('winner cells keep the old wording', () => {
  assert.equal(affectedText(cell({})), 'Sẽ gỡ An Nguyễn khỏi trận #7 (chưa đấu)');
  assert.equal(affectedText(cell({ effect: 'REVERT_AUTO' })), 'Sẽ gỡ An Nguyễn khỏi trận #7 (tự động xử thắng, sẽ được hoàn lại)');
  assert.equal(blockingText(cell({})), 'Trận #7 (An Nguyễn) đã đấu — sẽ bị xóa kết quả');
});

test('loser cells say the person is the semifinal loser going to the third-place match', () => {
  assert.equal(affectedText(cell({ via: 'LOSER' })), 'Sẽ gỡ An Nguyễn (người thua bán kết) khỏi trận tranh hạng Ba #7 (chưa đấu)');
  assert.equal(affectedText(cell({ via: 'LOSER', effect: 'REVERT_AUTO' })), 'Sẽ gỡ An Nguyễn (người thua bán kết) khỏi trận tranh hạng Ba #7 (tự động xử thắng, sẽ được hoàn lại)');
  assert.equal(blockingText(cell({ via: 'LOSER' })), 'Trận tranh hạng Ba #7 (An Nguyễn) đã đấu — sẽ bị xóa kết quả');
});
