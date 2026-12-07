import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftPinEntries, drawErrorText, keepFittingPins, pinsDroppedText, refusedPinIds, retryWithoutRefusedPins } from '../src/pages/event-hub/draw-pin-rules.ts';
import { draftSeedFallback, isDraftSizingFallback, seedWithoutOversizedGroupCount } from '../src/pages/event-hub/draw-preview-fallback.ts';

const known = new Map([
  ['e1', { id: 'e1', seed: 1, name: 'An' }],
  ['e3', { id: 'e3', seed: 3, name: 'Cường' }],
]);
const entryOf = (id) => known.get(id);

test('a lower seed count drops the position pins of seeds above it and keeps pins of unknown entries', () => {
  const pins = [{ entryId: 'e1', position: 8 }, { entryId: 'e3', position: 5 }, { entryId: 'e9', position: 2 }];
  assert.deepEqual(keepFittingPins(pins, { seedCount: 2 }, entryOf), [pins[0], pins[2]]);
  assert.deepEqual(keepFittingPins(pins, { seedCount: 4 }, entryOf), pins);
  assert.deepEqual(keepFittingPins(pins, {}, entryOf), pins);
});

test('a lower group count drops the pins to groups beyond it', () => {
  const pins = [{ entryId: 'e1', group: 'A' }, { entryId: 'e3', group: 'C' }];
  assert.deepEqual(keepFittingPins(pins, { groupCount: 2 }, entryOf), [pins[0]]);
  assert.deepEqual(keepFittingPins(pins, { groupCount: 3 }, entryOf), pins);
});

test('a refused pin is named by its player, and by its number only when the player is not known', () => {
  const failure = Object.assign(new Error('Có hạt giống được ghim không hợp lệ.'), { statusCode: 422, code: 'INVALID_PIN', errors: { 'pins.0': 'Vị trí ngoài nhánh (1–8)', 'pins.1': 'Chỉ ghim được hạt giống' } });
  const pins = [{ entryId: 'e3', position: 9 }, { entryId: 'e9', position: 2 }];
  assert.equal(drawErrorText(failure, 'x', pins, entryOf), 'Có hạt giống được ghim không hợp lệ. Ghim của Cường: Vị trí ngoài nhánh (1–8). Ghim thứ 2: Chỉ ghim được hạt giống.');
  assert.equal(drawErrorText(new Error('network'), 'Không tính được xem trước'), 'Không tính được xem trước');
});

test('a draft lists the seed and name of its pinned entries only', () => {
  const brief = (id, seed, displayName) => ({ id, seed, displayName });
  const draft = { pins: [{ entryId: 'e1', position: 8 }], positions: [{ entry: brief('e1', 1, 'An') }, { entry: brief('e2', 2, 'Bình') }, { entry: null }] };
  assert.deepEqual(draftPinEntries(draft), [{ id: 'e1', seed: 1, name: 'An' }]);
});

test('a first preview refusing the draft pins or seed count retries once without both', () => {
  const seed = { kind: 'MAIN', seedCount: 4, pins: [{ entryId: 'e1', position: 8 }], separateByUnit: true };
  for (const code of ['INVALID_PIN', 'INVALID_SEED', 'PINS_REQUIRE_SNAKE']) assert.deepEqual(draftSeedFallback(seed, { code }), { kind: 'MAIN', separateByUnit: true });
  assert.equal(draftSeedFallback({ kind: 'MAIN', separateByUnit: true }, { code: 'INVALID_PIN' }), null);
  assert.equal(draftSeedFallback(seed, { code: 'OTHER' }), null);
  assert.equal(isDraftSizingFallback(null, seed, { code: 'INVALID_PIN' }), true);
  assert.equal(isDraftSizingFallback({ kind: 'MAIN' }, seed, { code: 'INVALID_PIN' }), false);
});

test('the oversized group count fallback drops the draft pins too', () => {
  const seed = { kind: 'GROUP', groupCount: 2, groupSeedingMode: 'SNAKE', pins: [{ entryId: 'e1', group: 'B' }] };
  assert.deepEqual(seedWithoutOversizedGroupCount(seed, { code: 'GROUP_TOO_LARGE' }), { kind: 'GROUP', groupSeedingMode: 'SNAKE' });
});

test('the pins a preview refused are those its fields name, or every pin sent when none is named', () => {
  const refusal = (errors) => Object.assign(new Error('Có hạt giống được ghim không hợp lệ.'), { statusCode: 422, code: 'INVALID_PIN', errors });
  const pins = [{ entryId: 'e1', position: 12 }, { entryId: 'e3', position: 5 }];
  assert.deepEqual(refusedPinIds(refusal({ 'pins.0': 'Vị trí ngoài nhánh (1–8)' }), pins), new Set(['e1']));
  assert.deepEqual(refusedPinIds(refusal({}), pins), new Set(['e1', 'e3']));
  assert.equal(refusedPinIds(refusal({ 'pins.0': 'x' }), []), null);
  assert.equal(refusedPinIds(Object.assign(new Error('x'), { statusCode: 422, code: 'INVALID_SEED' }), pins), null);
  assert.equal(refusedPinIds(new Error('network'), pins), null);
});

test('the retry after a pin refusal keeps a newer edit still waiting for the debounce and never carries a refused pin', () => {
  const refusal = Object.assign(new Error('Có hạt giống được ghim không hợp lệ.'), { statusCode: 422, code: 'INVALID_PIN', errors: { 'pins.0': 'Vị trí ngoài nhánh (1–8)' } });
  const pins = [{ entryId: 'e1', position: 12 }, { entryId: 'e3', position: 5 }];
  const refused = { kind: 'MAIN', qualifierCount: 0, seedCount: 4, pins };
  // Made while the refused body was in flight: its seed count must survive the retry.
  const newest = { kind: 'MAIN', qualifierCount: 0, seedCount: 2, pins };
  assert.deepEqual(retryWithoutRefusedPins(refusal, refused, newest), { entryIds: new Set(['e1']), body: { kind: 'MAIN', qualifierCount: 0, seedCount: 2, pins: [pins[1]] } });
  assert.deepEqual(retryWithoutRefusedPins(refusal, refused, null), { entryIds: new Set(['e1']), body: { kind: 'MAIN', qualifierCount: 0, seedCount: 4, pins: [pins[1]] } });
  // Every pin refused: the retry has no pins key at all; a newer body that sends no pins is retried as it is.
  const all = Object.assign(new Error('x'), { statusCode: 422, code: 'INVALID_PIN', errors: {} });
  assert.deepEqual(retryWithoutRefusedPins(all, refused, newest).body, { kind: 'MAIN', qualifierCount: 0, seedCount: 2 });
  assert.deepEqual(retryWithoutRefusedPins(refusal, refused, { kind: 'GROUP', groupSeedingMode: 'POT_ORDER' }).body, { kind: 'GROUP', groupSeedingMode: 'POT_ORDER' });
  // Each retry sends fewer pins than the refused body, so refusals cannot loop.
  let body = refused;
  for (let round = 0; round < 3; round++) {
    const retry = retryWithoutRefusedPins(refusal, body, null);
    if (!retry) break;
    assert.ok((retry.body.pins ?? []).length < body.pins.length);
    body = retry.body;
  }
  assert.equal('pins' in body, false);
  assert.equal(retryWithoutRefusedPins(new Error('network'), refused, newest), null);
});

test('the dropped-pins notice names the players when all are known, and says when the seed count went back to the default', () => {
  assert.equal(pinsDroppedText({ entryIds: ['e1', 'e3'], seedCountReset: false }, entryOf), 'Đã bỏ ghim của An, Cường vì không còn hợp lệ với thông số mới.');
  assert.equal(pinsDroppedText({ entryIds: ['e1', 'e9'], seedCountReset: false }, entryOf), 'Đã bỏ các ghim không còn hợp lệ.');
  assert.equal(pinsDroppedText({ entryIds: ['e3'], seedCountReset: true }, entryOf), 'Đã bỏ ghim của Cường vì không còn hợp lệ với thông số mới. Số hạt giống trở về mặc định.');
  assert.equal(pinsDroppedText({ entryIds: [], seedCountReset: true }, entryOf), 'Đã bỏ các ghim không còn hợp lệ. Số hạt giống trở về mặc định.');
});