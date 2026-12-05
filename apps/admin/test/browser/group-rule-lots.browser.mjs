import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const requireClient = createRequire(new URL('../../../client/package.json', import.meta.url));
const { chromium } = requireClient('@playwright/test');
const root = fileURLToPath(new URL('../../', import.meta.url));
const artifacts = path.join(root, 'test-results/group-rule-lots');
let server, browser, origin;

before(async () => {
  server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
  await mkdir(artifacts, { recursive: true });
});
after(async () => { await browser?.close(); await server?.close(); });

async function open(width, query = '') {
  const page = await browser.newPage({ viewport: { width, height: 1400 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const submitted = [];
  await page.route('**/test/submit', (route) => { submitted.push(route.request().postDataJSON()); return route.fulfill({ json: {} }); });
  await page.goto(`${origin}/test/browser/group-rule-lots.html${query}`);
  await page.getByLabel('Điểm khi bị truất quyền').waitFor();
  return { page, errors, submitted };
}

for (const width of [390, 1440]) {
  test(`rule form sends the disqualified points and the lot switch at ${width}px`, async () => {
    const { page, errors, submitted } = await open(width);
    try {
      const dq = page.getByLabel('Điểm khi bị truất quyền');
      assert.equal(await dq.getAttribute('placeholder'), 'Như trận dang dở');
      assert.ok(await page.getByText('Để trống: tính như trận dang dở. Luật ITTF/VN: 0.').isVisible());
      const lots = page.getByRole('switch', { name: 'Tự bốc thăm khi vẫn hòa' });
      assert.ok(await page.getByText(/Bảng đã đấu xong mà các VĐV vẫn bằng nhau/).isVisible());
      assert.equal(await lots.getAttribute('aria-checked'), 'false');

      await page.getByRole('button', { name: 'Lưu' }).click();
      await page.waitForTimeout(200);
      assert.deepEqual([submitted[0].pointsDisqualifiedLoss, submitted[0].autoDrawLots], [null, false]);

      await dq.fill('0');
      await lots.click();
      await page.getByRole('button', { name: 'Lưu' }).click();
      await page.waitForTimeout(200);
      assert.deepEqual([submitted[1].pointsDisqualifiedLoss, submitted[1].autoDrawLots], [0, true]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: path.join(artifacts, `${width}-form.png`), fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });
}

test('both fields are disabled once the rule is locked', async () => {
  const { page, errors } = await open(1440, '?locked=1');
  try {
    assert.ok(await page.getByLabel('Điểm khi bị truất quyền').isDisabled());
    assert.ok(await page.getByRole('switch', { name: 'Tự bốc thăm khi vẫn hòa' }).isDisabled());
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('standings mark lot-decided rows with the "Bốc thăm" tag and its tooltip', async () => {
  const { page, errors } = await open(1440);
  try {
    const tags = page.getByRole('table').getByText('Bốc thăm', { exact: true });
    assert.equal(await tags.count(), 3);
    await tags.first().focus();
    await page.getByRole('tooltip', { name: 'Xếp bằng bốc thăm tự động' }).waitFor();
    const dung = page.getByRole('row', { name: /Dũng/ });
    assert.equal(await dung.getByText('Bốc thăm', { exact: true }).count(), 0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});
