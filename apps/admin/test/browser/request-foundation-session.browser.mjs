// Lost-session behaviour (re-login modal) and the busy state of useApiMutation, on the real /player-claims route.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { artifacts, decision, expect, NOTE, open, pressUntil, relogin, sendApproval, signInButton, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const OK = { json: { data: {} } };

async function signInAgain(page, state) {
  await relogin(page).getByLabel('Mật khẩu').fill('secret-pass');
  await pressUntil(signInButton(page), () => state.signIns > 0);
}

for (const width of [390, 1440]) {
  test(`idle 401 opens a modal that only Đăng xuất can close; sign-in retries the same body and keeps the note at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: ['IDLE', OK] });
    try {
      await sendApproval(page, state);
      await expect(relogin(page)).toBeVisible();
      await expect(relogin(page)).toHaveCSS('opacity', '1');
      await expect(relogin(page).getByText('Tài khoản: browser@example.test')).toBeVisible();
      await expect(relogin(page).getByText('Phiên đã hết hạn do không thao tác.')).toBeVisible();
      await expect(decision(page).getByRole('textbox')).toHaveValue(NOTE);
      await page.screenshot({ path: path.join(artifacts, `${width}-relogin.png`), fullPage: true });
      await page.mouse.click(3, 3);
      await page.keyboard.press('Escape');
      await expect(relogin(page)).toBeVisible();
      assert.equal(state.signOuts, 0);
      await signInAgain(page, state);
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      await expect(decision(page)).toBeHidden();
      assert.deepEqual(state.signInBody, { email: 'browser@example.test', password: 'secret-pass' });
      assert.equal(state.writes.length, 2);
      assert.deepEqual(state.writes[1].body, state.writes[0].body);
      assert.deepEqual(state.writes[0].body, { note: NOTE });
      assert.equal(state.writes[0].background, undefined);
      assert.deepEqual(state.errors, []);
    } finally { await page.context().close(); }
  });

  test(`UNAUTHORIZED opens the same modal with the expired-session reason at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: ['UNAUTHORIZED', OK] });
    try {
      await sendApproval(page, state);
      await expect(relogin(page).getByText('Phiên đăng nhập đã hết thời hạn.')).toBeVisible();
      await signInAgain(page, state);
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      assert.equal(state.writes.length, 2);
    } finally { await page.context().close(); }
  });

  test(`a refused password stays on the field; Đăng xuất goes to /login and the modal does not come back at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: ['IDLE'] });
    try {
      await page.route('**/api/v1/auth/sign-in/email', (route) => { state.refused = (state.refused ?? 0) + 1; return route.fulfill({ status: 401, json: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid' } }); });
      await sendApproval(page, state);
      await relogin(page).getByLabel('Mật khẩu').fill('wrong');
      await pressUntil(signInButton(page), () => state.refused > 0);
      await expect(relogin(page).getByText('Email hoặc mật khẩu không đúng.')).toBeVisible();
      assert.equal(state.writes.length, 1);
      await relogin(page).getByRole('button', { name: 'Đăng xuất', exact: true }).click();
      await expect(page).toHaveURL(`${harness.origin}/login`);
      await expect(page.getByText('Đăng nhập quản trị')).toBeVisible();
      await expect(relogin(page)).toBeHidden();
      assert.equal(state.signOuts, 1);
    } finally { await page.context().close(); }
  });

  test(`a 401 while the session is still alive is retried without asking for a password at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width, { approve: ['LATE_401', OK] });
    try {
      await sendApproval(page, state);
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      assert.equal(state.writes.length, 2);
      assert.equal(state.signIns, 0);
      await expect(relogin(page)).toBeHidden();
    } finally { await page.context().close(); }
  });

  test(`a list query that gets 401 opens the modal and reloads after sign-in at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width);
    try {
      state.dead = true;
      const before = state.lists;
      await page.getByRole('searchbox').fill('Visitor');
      await page.getByRole('searchbox').press('Enter');
      await expect(relogin(page)).toBeVisible({ timeout: 20_000 });
      await signInAgain(page, state);
      await expect(relogin(page)).toBeHidden();
      await expect(page.getByText('Visitor 1')).toBeVisible();
      assert.ok(state.lists > before + 1, 'the list was requested again after sign-in');
    } finally { await page.context().close(); }
  });

  test(`the dialog stays busy until the refreshed list arrives, so a second click sends nothing at ${width}px`, { timeout: 60_000 }, async () => {
    const { page, state } = await open(harness, width);
    try {
      let release;
      state.holdList = new Promise((resolve) => { release = resolve; });
      await sendApproval(page, state);
      const button = decision(page).getByRole('button', { name: /Duyệt$/ });
      await expect(button).toHaveClass(/ant-btn-loading/);
      await expect(page.getByText('Đã duyệt yêu cầu liên kết')).toBeVisible();
      await button.click({ force: true });
      await page.waitForTimeout(300);
      assert.equal(state.writes.length, 1);
      await expect(decision(page)).toBeVisible();
      release();
      await expect(decision(page)).toBeHidden();
      assert.equal(state.writes.length, 1);
    } finally { await page.context().close(); }
  });
}
