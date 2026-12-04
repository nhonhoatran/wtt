import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const requireClient = createRequire(new URL('../../../client/package.json', import.meta.url));
const { chromium, expect } = requireClient('@playwright/test');
const adminRoot = fileURLToPath(new URL('../../', import.meta.url));
let server;
let browser;
let origin;

before(async () => {
  server = await createServer({ root: adminRoot, configFile: path.join(adminRoot, 'vite.config.ts'), server: { host: '127.0.0.1', port: 0, strictPort: false }, clearScreen: false });
  await server.listen();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function open() {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/test/browser/shared-ui-parts.html`);
  return { page, errors };
}

test('load errors show the title and retry from the page-level result and the inline alert', async () => {
  const { page, errors } = await open();
  try {
    await page.getByText('Không tải được danh sách buổi thi đấu').waitFor();
    const alert = page.getByRole('alert').filter({ hasText: 'Không tải được số đăng ký' });
    await expect(alert).toHaveClass(/ant-alert-warning/);
    await page.getByRole('button', { name: 'Thử lại' }).first().click();
    await expect(page.getByLabel('Số lần thử lại')).toHaveText('1');
    await alert.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByLabel('Số lần thử lại')).toHaveText('11');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('status tags show the label, colour known statuses and fall back to the raw value', async () => {
  const { page, errors } = await open();
  try {
    await expect(page.locator('.ant-tag', { hasText: 'Đã chốt' })).toHaveClass(/ant-tag-green/);
    await expect(page.locator('.ant-tag', { hasText: 'NEW' })).toBeVisible();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test('the reason field hints only once typed text is too short, shows the server refusal and caps the length', async () => {
  const { page, errors } = await open();
  try {
    const box = page.getByLabel('Lý do');
    await expect(page.getByText('Ghi vào nhật ký thao tác.')).toBeVisible();
    await expect(page.getByText('Lý do tối thiểu 10 ký tự')).toHaveCount(0);
    await box.fill('ngắn');
    await expect(page.getByText('Lý do tối thiểu 10 ký tự')).toBeVisible();
    await box.fill('đủ dài để lưu');
    await expect(page.getByText('Lý do tối thiểu 10 ký tự')).toHaveCount(0);
    await box.fill('x'.repeat(30));
    assert.equal((await box.inputValue()).length, 20);
    await box.fill('rejected');
    await expect(page.getByText('Lý do bị từ chối')).toBeVisible();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
