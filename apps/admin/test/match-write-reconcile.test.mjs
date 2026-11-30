import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gamesArePrefix, ownSaveLanded, writeLanded } from '../src/pages/results/match-write-reconcile.ts';

const saved = (score1, score2, number = 1) => ({ number, score1, score2 });
const fresh = (patch) => ({ version: 5, status: 'LIVE', resultType: null, winnerSide: null, games: [], ...patch });
const body = (patch) => ({ expectedVersion: 4, ...patch });

test('nothing landed while the version has not moved', () => {
  assert.equal(writeLanded('start', body({}), fresh({ version: 4 })), false);
  assert.equal(writeLanded('save-progress', body({ games: [] }), fresh({ version: 4 })), false);
});

test('start and reopen land when the match is LIVE at a newer version', () => {
  assert.equal(writeLanded('start', body({}), fresh({})), true);
  assert.equal(writeLanded('start', body({}), fresh({ status: 'SCHEDULED' })), false);
  assert.equal(writeLanded('reopen', body({}), fresh({})), true);
  assert.equal(writeLanded('reopen', body({}), fresh({ status: 'OFFICIAL' })), false);
});

test('save-progress needs the same games', () => {
  const sent = [{ score1: 11, score2: 5 }];
  assert.equal(writeLanded('save-progress', body({ games: sent }), fresh({ games: [saved(11, 5)] })), true);
  assert.equal(writeLanded('save-progress', body({ games: sent }), fresh({ games: [saved(11, 6)] })), false);
  assert.equal(writeLanded('save-progress', body({ games: sent }), fresh({ games: [saved(11, 5), saved(3, 1, 2)] })), false);
  assert.equal(writeLanded('save-progress', body({ games: sent }), fresh({ status: 'SCHEDULED', games: [saved(11, 5)] })), false);
});

test('confirm needs OFFICIAL, the same result type and games, and the winner when one was sent', () => {
  const sent = { resultType: 'RETIRED', winnerSide: 1, games: [{ score1: 11, score2: 5 }, { score1: 7, score2: 3 }] };
  const official = { status: 'OFFICIAL', resultType: 'RETIRED', winnerSide: 1, games: [saved(11, 5), saved(7, 3, 2)] };
  assert.equal(writeLanded('confirm', body(sent), fresh(official)), true);
  assert.equal(writeLanded('confirm', body(sent), fresh({ ...official, winnerSide: 2 })), false);
  assert.equal(writeLanded('confirm', body(sent), fresh({ ...official, resultType: 'NORMAL' })), false);
  assert.equal(writeLanded('confirm', body(sent), fresh({ ...official, games: [saved(11, 5)] })), false);
  assert.equal(writeLanded('confirm', body(sent), fresh({ ...official, status: 'LIVE' })), false);
  const noWinner = { resultType: sent.resultType, games: sent.games };
  assert.equal(writeLanded('confirm', body(noWinner), fresh({ ...official, winnerSide: 2 })), true);
});

test('amend-scores needs OFFICIAL with the amended games', () => {
  const sent = [{ score1: 11, score2: 9 }];
  assert.equal(writeLanded('amend-scores', body({ games: sent }), fresh({ status: 'OFFICIAL', games: [saved(11, 9)] })), true);
  assert.equal(writeLanded('amend-scores', body({ games: sent }), fresh({ status: 'OFFICIAL', games: [saved(11, 7)] })), false);
});

test('un-start needs SCHEDULED with no games', () => {
  assert.equal(writeLanded('un-start', body({}), fresh({ status: 'SCHEDULED' })), true);
  assert.equal(writeLanded('un-start', body({}), fresh({ status: 'SCHEDULED', games: [saved(11, 5)] })), false);
  assert.equal(writeLanded('un-start', body({}), fresh({})), false);
});

test('games already saved are a prefix of the games being sent', () => {
  const sent = [{ score1: 11, score2: 5 }, { score1: 7, score2: 11 }];
  assert.equal(gamesArePrefix([saved(11, 5)], sent), true);
  assert.equal(gamesArePrefix([], sent), true);
  assert.equal(gamesArePrefix([saved(11, 5), saved(7, 11, 2)], sent), true);
  assert.equal(gamesArePrefix([saved(11, 6)], sent), false);
  assert.equal(gamesArePrefix([saved(11, 5), saved(7, 11, 2), saved(1, 0, 3)], sent), false);
});

test('an own save that landed lets save-progress and confirm be sent once more on the new version', () => {
  const sent = { games: [{ score1: 11, score2: 5 }, { score1: 11, score2: 7 }] };
  const live = fresh({ games: [saved(11, 5)] });
  assert.equal(ownSaveLanded('save-progress', body(sent), live), true);
  assert.equal(ownSaveLanded('confirm', body({ ...sent, resultType: 'NORMAL' }), live), true);
  assert.equal(ownSaveLanded('save-progress', body(sent), fresh({ version: 4, games: [saved(11, 5)] })), false);
  assert.equal(ownSaveLanded('save-progress', body(sent), fresh({ games: [saved(9, 5)] })), false);
  assert.equal(ownSaveLanded('save-progress', body(sent), fresh({ games: [] })), false);
  assert.equal(ownSaveLanded('save-progress', body(sent), fresh({ status: 'OFFICIAL', games: [saved(11, 5)] })), false);
  assert.equal(ownSaveLanded('amend-scores', body(sent), live), false);
});
