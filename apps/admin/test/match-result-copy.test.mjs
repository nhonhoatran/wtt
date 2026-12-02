import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmResultText, feedsLaterMatch, resultNoticeText } from '../src/pages/results/match-result-copy.ts';

const match = (drawKind, roundCode) => ({ drawKind, roundCode });

test('only matches with a next match say the winner moves on', () => {
  assert.equal(feedsLaterMatch(match('MAIN', 'SF')), true);
  assert.equal(feedsLaterMatch(match('MAIN', 'R16')), true);
  assert.equal(feedsLaterMatch(match('QUALIFYING', 'QF-1')), true);
  assert.equal(feedsLaterMatch(match('MAIN', 'F')), false);
  assert.equal(feedsLaterMatch(match('MAIN', '3P')), false);
  assert.equal(feedsLaterMatch(match('GROUP', 'GR1')), false);
});

test('the two drawer sentences follow it', () => {
  assert.equal(resultNoticeText(match('MAIN', 'SF')), 'Sau khi xác nhận, kết quả hiện trên trang giải và người thắng được đưa vào vòng sau.');
  assert.equal(resultNoticeText(match('MAIN', 'F')), 'Sau khi xác nhận, kết quả hiện trên trang giải.');
  assert.equal(confirmResultText(match('MAIN', 'QF')), 'Kết quả sẽ hiện trên trang giải và người thắng vào vòng sau.');
  assert.equal(confirmResultText(match('MAIN', '3P')), 'Kết quả sẽ hiện trên trang giải.');
});
