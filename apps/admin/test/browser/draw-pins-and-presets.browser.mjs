// Seed pins, seed-count shortcuts and knockout switches in the admin draw wizard: what each control sends, the Tab order,
// pins dropped when the params change or a redrawn draft's pins went stale, the refused pin message and the warning toasts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();

const DEFAULTS = { seedPercent: 25, groupSize: 3, advancePerGroup: 2, bestPlacedCount: 0 };
// Seeds of the fixture entries (An, Bình, Cường, Dũng); Em and Giang are unseeded.
const SEEDS = { e1: 1, e2: 2, e3: 3, e4: 4 };

// Six entries in both cases; a knockout of 6 is a bracket of 8 (2 BYE), so at most 4 seeds and the 8 and 16 shortcuts are off.
// Qualifier slots join the bracket: 4 of them make it 16.
const sizeOf = (body) => 2 ** Math.ceil(Math.log2(6 + (body.qualifierCount ?? 0)));
const previewReply = (body) => {
  const seedCount = body.seedCount ?? 4;
  const pins = body.pins ?? null;
  if (body.kind === 'GROUP') {
    const groupCount = body.groupCount ?? 2;
    return {
      size: null, byeCount: 0, seedCount, qualifierSlots: 0, groupCount, sectionSizes: Array.from({ length: groupCount }, () => 6 / groupCount),
      params: {
        kind: 'GROUP', entryCount: 6, seedCount, qualifierCount: null, groupCount, groupSize: 6 / groupCount, advancePerGroup: body.advancePerGroup ?? 2, bestPlacedCount: 0,
        groupSeedingMode: body.groupSeedingMode ?? 'POT_ORDER', separateByUnit: body.separateByUnit ?? false, pins,
      },
      defaults: DEFAULTS, existingDraw: null, unitOutlook: { total: 6, withUnit: 0, floor: 0, crowded: [] },
    };
  }
  const qualifiers = body.qualifierCount ?? 0;
  const size = sizeOf(body);
  return {
    size, byeCount: size - 6 - qualifiers, seedCount, qualifierSlots: qualifiers, groupCount: null, sectionSizes: [],
    params: { kind: 'MAIN', entryCount: 6, seedCount, qualifierCount: qualifiers, separateByUnit: body.separateByUnit ?? false, balanceByesByHalf: body.balanceByesByHalf ?? false, pins },
    defaults: DEFAULTS, existingDraw: null,
  };
};

const PIN_MESSAGE = 'Có hạt giống được ghim không hợp lệ.';
const dropNotice = (names) => `Đã bỏ ghim của ${names} vì không còn hợp lệ với thông số mới.`;

// The API's own checks, as far as these specs need them: a position pin needs a seed within the seed count and a position in the bracket,
// a group pin an existing group.
function refusal(body, state) {
  if (!body.pins) return null;
  if (state.refusePins) return { code: 'INVALID_PIN', message: PIN_MESSAGE, fields: { 'pins.0': 'Vị trí ngoài nhánh (1–8)' } };
  const fields = {};
  body.pins.forEach((pin, i) => {
    if ('position' in pin && !(state.seeds[pin.entryId] <= (body.seedCount ?? 4))) fields[`pins.${i}`] = 'Chỉ ghim được hạt giống';
    else if ('position' in pin && pin.position > sizeOf(body)) fields[`pins.${i}`] = `Vị trí ngoài nhánh (1–${sizeOf(body)})`;
    if ('group' in pin && pin.group.charCodeAt(0) - 65 >= (body.groupCount ?? 2)) fields[`pins.${i}`] = `Không có bảng ${pin.group}`;
  });
  return Object.keys(fields).length > 0 ? { code: 'INVALID_PIN', message: PIN_MESSAGE, fields } : null;
}

async function open(path, { warnings, seeds = SEEDS } = {}) {
  const page = await harness.browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // `holdRefusals`: a promise every refused preview waits for, so a spec can edit the form while a refusal is in flight.
  const state = { errors: [], previews: [], commits: [], refusePins: false, seeds, holdRefusals: null };
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/me')) return route.fulfill({ json: { data: { id: 'admin', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (url.pathname.endsWith('/draws/preview')) {
      const body = request.postDataJSON();
      state.previews.push(body);
      const error = refusal(body, state);
      if (error) {
        await state.holdRefusals;
        return route.fulfill({ status: 422, json: { error } });
      }
      return route.fulfill({ json: { data: previewReply(body) } });
    }
    if (request.method() === 'POST' && url.pathname.endsWith('/sub-events/s1/draws')) { state.commits.push(request.postDataJSON()); return route.fulfill({ json: { data: {}, ...(warnings && { warnings }) } }); }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/test/browser/draw-pins-and-presets.html?${path}`);
  return { page, state };
}

const next = (page) => page.getByRole('button', { name: /Tiếp tục$/ }).click();
const back = (page) => page.getByRole('button', { name: /Quay lại$/ }).click();
const drawNow = (page) => page.getByRole('button', { name: /Bốc thăm$/ }).click();
const lastHasPins = (state) => Boolean(state.previews.at(-1) && 'pins' in state.previews.at(-1));

test('the seed-count shortcuts fill the field and are off above half the bracket or the entries', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main');
  try {
    const field = page.getByRole('spinbutton', { name: 'Số hạt giống' });
    await expect(field).toHaveValue('4');
    assert.deepEqual(state.previews[0], { kind: 'MAIN' });
    await expect(page.getByRole('button', { name: 'Đặt 2 hạt giống' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Đặt 4 hạt giống' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Đặt 8 hạt giống' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Đặt 16 hạt giống' })).toBeDisabled();
    await page.getByRole('button', { name: 'Đặt 2 hạt giống' }).click();
    await expect(field).toHaveValue('2');
    await expect.poll(() => state.previews.at(-1)?.seedCount).toBe(2);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('the knockout switches start off and send separateByUnit and balanceByesByHalf', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main');
  try {
    const separate = page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' });
    const balance = page.getByRole('switch', { name: 'Chia đều BYE cho hai nửa nhánh' });
    await expect(separate).not.toBeChecked();
    await expect(balance).not.toBeChecked();
    await expect(page.getByText('Hạt giống được ưu tiên trước, rồi mới tách đơn vị.', { exact: true })).toBeVisible();
    await separate.click();
    await expect.poll(() => state.previews.at(-1)?.separateByUnit).toBe(true);
    await balance.click();
    await expect.poll(() => state.previews.at(-1)?.balanceByesByHalf).toBe(true);
    await next(page);
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], { kind: 'MAIN', seedCount: 4, separateByUnit: true, balanceByesByHalf: true });
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a main draw fed by the groups offers unit separation only: no shortcuts, no BYE switch, no pins', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=fed');
  try {
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).toBeVisible();
    await expect(page.getByText('Hạt giống và luật nhất–nhì cùng bảng được ưu tiên trước, rồi mới tách đơn vị.', { exact: true })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Chia đều BYE cho hai nửa nhánh' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Đặt 2 hạt giống' })).toHaveCount(0);
    await page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' }).click();
    await expect.poll(() => state.previews.at(-1)?.separateByUnit).toBe(true);
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], { kind: 'MAIN', separateByUnit: true });
  } finally { await page.close(); }
});

test('a seed pinned to a position is sent as pins, Tab visits each pin cell after its seed cell, and PIN_OFF_PATTERN shows its toast', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main', { warnings: ['PIN_OFF_PATTERN'] });
  try {
    await next(page);
    await expect(page.getByRole('columnheader', { name: 'Ghim' })).toBeVisible();
    await expect(page.getByText('Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống. Vị trí từ 1 đến 8.', { exact: true })).toBeVisible();
    // Seeds 1–4 can be pinned; unseeded rows have no pin cell.
    await expect(page.getByRole('spinbutton', { name: /^Ghim của / })).toHaveCount(4);
    await expect(page.getByRole('spinbutton', { name: 'Ghim của Em' })).toHaveCount(0);

    await page.getByRole('spinbutton', { name: 'Hạt giống của An' }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('spinbutton', { name: 'Ghim của An' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('spinbutton', { name: 'Hạt giống của Bình' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('spinbutton', { name: 'Ghim của An' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('spinbutton', { name: 'Hạt giống của An' })).toBeFocused();

    await page.getByRole('spinbutton', { name: 'Ghim của Bình' }).fill('3');
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e2', position: 3 }]);
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0].pins, [{ entryId: 'e2', position: 3 }]);
    await expect(page.getByText('Có hạt giống được ghim ngoài vị trí theo luật', { exact: true })).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a refused pin names its player in the preview error, and clearing it drops the pins key', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main');
  try {
    state.refusePins = true;
    await next(page);
    const cell = page.getByRole('spinbutton', { name: 'Ghim của An' });
    await cell.fill('5');
    await expect(page.getByText(`${PIN_MESSAGE} Ghim của An: Vị trí ngoài nhánh (1–8).`, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeDisabled();
    await cell.fill('');
    await expect.poll(() => lastHasPins(state)).toBe(false);
    await expect(page.getByText(/Ghim của An:/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeEnabled();
  } finally { await page.close(); }
});

test('a lower seed count drops the pins of seeds above it before the preview, so the params step never gets stuck', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main');
  try {
    await next(page);
    await page.getByRole('spinbutton', { name: 'Ghim của Dũng' }).fill('3');
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e4', position: 3 }]);
    await back(page);
    await expect(page.getByText(dropNotice('Dũng'), { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Đặt 2 hạt giống' }).click();
    await expect.poll(() => state.previews.at(-1)?.seedCount).toBe(2);
    assert.equal(lastHasPins(state), false);
    // Dropped before the preview (no refusal ever sent), and the wizard says whose pin went.
    assert.equal(state.previews.some((body) => body.seedCount === 2 && body.pins), false);
    await expect(page.getByText(dropNotice('Dũng'), { exact: true })).toBeVisible();
    await expect(page.getByText(PIN_MESSAGE, { exact: false })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeEnabled();

    // Back to 4 seeds and Dũng pinned again by hand: the notice of the earlier drop is gone.
    await page.getByRole('button', { name: 'Đặt 4 hạt giống' }).click();
    await expect.poll(() => state.previews.at(-1)?.seedCount).toBe(4);
    await next(page);
    await page.getByRole('spinbutton', { name: 'Ghim của Dũng' }).fill('3');
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e4', position: 3 }]);
    await back(page);
    await expect(page.getByRole('spinbutton', { name: 'Số hạt giống' })).toHaveValue('4');
    await expect(page.getByText(dropNotice('Dũng'), { exact: true })).toHaveCount(0);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('group pins appear only with snake seeding, send the chosen group, drop when the group count shrinks; PIN_OUTSIDE_TIER shows its toast', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=group', { warnings: ['PIN_OUTSIDE_TIER'] });
  try {
    await next(page);
    await expect(page.getByRole('columnheader', { name: 'Ghim' })).toHaveCount(0);
    await back(page);
    await page.getByText('Rắn (ITTF): 1→A, 2→B… rồi quay lại', { exact: true }).click();
    await expect.poll(() => state.previews.at(-1)?.groupSeedingMode).toBe('SNAKE');
    await next(page);
    await expect(page.getByText('Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống.', { exact: true })).toBeVisible();
    await page.getByRole('combobox', { name: 'Ghim của Cường' }).click();
    await page.locator('.ant-select-item-option', { hasText: 'Bảng B' }).click();
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e3', group: 'B' }]);

    // One group only: the pin to B no longer fits and is dropped before the preview.
    await back(page);
    await page.getByRole('spinbutton', { name: 'Số bảng' }).fill('1');
    await expect.poll(() => state.previews.at(-1)?.groupCount).toBe(1);
    assert.equal(lastHasPins(state), false);
    await expect(page.getByText(dropNotice('Cường'), { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeEnabled();

    await page.getByRole('spinbutton', { name: 'Số bảng' }).fill('2');
    await expect.poll(() => state.previews.at(-1)?.groupCount).toBe(2);
    await next(page);
    await page.getByRole('combobox', { name: 'Ghim của Cường' }).click();
    await page.locator('.ant-select-item-option', { hasText: 'Bảng A' }).click();
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e3', group: 'A' }]);
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.equal(state.commits[0].groupSeedingMode, 'SNAKE');
    assert.deepEqual(state.commits[0].pins, [{ entryId: 'e3', group: 'A' }]);
    await expect(page.getByText('Có hạt giống được ghim vào bảng ngoài nhóm hạt giống của mình', { exact: true })).toBeVisible();
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('redrawing a draft keeps its switches and pins, in the form and in an untouched commit', { timeout: 90_000 }, async () => {
  const draft = { kind: 'MAIN', separateByUnit: true, balanceByesByHalf: true, seedCount: 4, pins: [{ entryId: 'e3', position: 8 }] };
  const { page, state } = await open('case=main&draft=1');
  try {
    // The form shows once the first preview answered, so the first body is recorded by then.
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).toBeChecked();
    await expect(page.getByRole('switch', { name: 'Chia đều BYE cho hai nửa nhánh' })).toBeChecked();
    assert.deepEqual(state.previews[0], draft);
    await next(page);
    await expect(page.getByRole('spinbutton', { name: 'Ghim của Cường' })).toHaveValue('8');
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], draft);
  } finally { await page.close(); }
});

test('redrawing a draft and lowering the seed count drops the draft pin of a seed above it', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=main&draft=1');
  try {
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).toBeChecked();
    await page.getByRole('button', { name: 'Đặt 2 hạt giống' }).click();
    await expect.poll(() => state.previews.at(-1)?.seedCount).toBe(2);
    assert.equal(lastHasPins(state), false);
    await expect(page.getByText(dropNotice('Cường'), { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeEnabled();
  } finally { await page.close(); }
});

test('a draft whose pins went stale reopens without them and their seed count, with a notice', { timeout: 90_000 }, async () => {
  // Cường's seed was cleared after the draft: the API refuses the draft's pin on the first preview.
  const { page, state } = await open('case=main&draft=1', { seeds: { e1: 1, e2: 2, e4: 4 } });
  try {
    await expect(page.getByText(`Đã bỏ ghim của Cường vì không còn hợp lệ với thông số mới. Số hạt giống trở về mặc định.`, { exact: true })).toBeVisible();
    assert.equal(state.previews.length >= 2, true);
    assert.deepEqual(state.previews[1], { kind: 'MAIN', separateByUnit: true, balanceByesByHalf: true });
    await expect(page.getByText(PIN_MESSAGE, { exact: false })).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Tách VĐV cùng đơn vị' })).toBeChecked();
    await next(page);
    await expect(page.getByRole('spinbutton', { name: 'Ghim của Cường' })).toHaveValue('');
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.deepEqual(state.commits[0], { kind: 'MAIN', separateByUnit: true, balanceByesByHalf: true });
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('a qualifier count that shrinks the bracket below a pinned position drops that pin and previews again, with a notice', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=qual');
  try {
    const qualifiers = page.getByRole('spinbutton', { name: 'Số suất dành cho vòng loại' });
    await qualifiers.fill('4');
    await expect.poll(() => state.previews.at(-1)?.qualifierCount).toBe(4);
    await next(page);
    await expect(page.getByText('Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống. Vị trí từ 1 đến 16.', { exact: true })).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Ghim của An' }).fill('12');
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e1', position: 12 }]);

    // Back to the params: without qualifiers the bracket is 8, so position 12 is refused and the pin is dropped.
    await back(page);
    await qualifiers.fill('0');
    await expect(page.getByText(dropNotice('An'), { exact: true })).toBeVisible();
    await expect.poll(() => state.previews.at(-1) && { qualifierCount: state.previews.at(-1).qualifierCount, pinned: 'pins' in state.previews.at(-1) }).toEqual({ qualifierCount: 0, pinned: false });
    assert.ok(state.previews.some((body) => body.qualifierCount === 0 && body.pins?.length === 1), 'the refused body was sent once with the pin');
    await expect(page.getByText(PIN_MESSAGE, { exact: false })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Tiếp tục$/ })).toBeEnabled();
    await next(page);
    await expect(page.getByRole('spinbutton', { name: 'Ghim của An' })).toHaveValue('');
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});

test('an edit made while a refused preview is in flight survives the retry without the refused pin, up to the commit', { timeout: 90_000 }, async () => {
  const { page, state } = await open('case=qual');
  try {
    const qualifiers = page.getByRole('spinbutton', { name: 'Số suất dành cho vòng loại' });
    await qualifiers.fill('4');
    await expect.poll(() => state.previews.at(-1)?.qualifierCount).toBe(4);
    await next(page);
    await page.getByRole('spinbutton', { name: 'Ghim của An' }).fill('12');
    await expect.poll(() => state.previews.at(-1)?.pins).toEqual([{ entryId: 'e1', position: 12 }]);
    await back(page);

    // The refusal of "no qualifiers" (position 12 is outside the bracket of 8) is held until the seed count was changed,
    // so it lands while that edit still waits for the debounce.
    let release;
    state.holdRefusals = new Promise((resolve) => { release = resolve; });
    await qualifiers.fill('0');
    await expect.poll(() => state.previews.some((body) => body.qualifierCount === 0 && body.pins?.length === 1)).toBe(true);
    await page.getByRole('button', { name: 'Đặt 2 hạt giống' }).click();
    release();

    await expect(page.getByText(dropNotice('An'), { exact: true })).toBeVisible();
    await expect.poll(() => state.previews.at(-1) && { qualifierCount: state.previews.at(-1).qualifierCount, seedCount: state.previews.at(-1).seedCount, pinned: 'pins' in state.previews.at(-1) })
      .toEqual({ qualifierCount: 0, seedCount: 2, pinned: false });
    await expect(page.getByRole('spinbutton', { name: 'Số hạt giống' })).toHaveValue('2');
    await expect(page.getByText(PIN_MESSAGE, { exact: false })).toHaveCount(0);
    await next(page);
    await next(page);
    await drawNow(page);
    await expect.poll(() => state.commits.length).toBe(1);
    assert.equal(state.commits[0].seedCount, 2);
    assert.equal(state.commits[0].qualifierCount, 0);
    assert.equal('pins' in state.commits[0], false);
    assert.deepEqual(state.errors, []);
  } finally { await page.close(); }
});