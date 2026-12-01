import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, type ContentWorld } from './support/content-fixture';
import { signInThroughForm, test, type OnlineRegistrationWorld, type PlayerKey } from './support/online-registration-world';

const TOGGLE = 'Đồng đội chưa có hồ sơ? Gửi thông tin đồng đội';
const CONSENT = 'Tôi xác nhận đồng đội đồng ý để BTC dùng thông tin này tạo hồ sơ.';
const BIRTH = '2008-03-09';
const card = (page: Page, text: string | RegExp) => page.getByRole('article').filter({ hasText: text });
const disclosure = (page: Page) => page.locator('details').filter({ hasText: TOGGLE });
const submit = (page: Page) => page.getByRole('button', { name: 'Gửi đăng ký', exact: true });

async function openDoublesForm(cms: ContentWorld, page: Page, reg: OnlineRegistrationWorld, visitor: { id: string; email: string }, own: PlayerKey) {
  // One approved claim per player and the world is shared by the worker's other specs: take the player over, give it back in afterEach.
  await cms.db.playerClaim.deleteMany({ where: { playerId: reg.players[own].id } });
  await reg.grantPlayer(visitor.id, own);
  await signInThroughForm(page, visitor.email);
  await expect(page).toHaveURL(/\/vi\/account$/);
  await page.goto(`/vi/account/register/${reg.slug}`);
  await page.getByLabel('Nội dung thi đấu').selectOption(reg.subEvents.MD.id);
}

async function searchPartner(page: Page, name: string) {
  await page.getByLabel('Tìm đồng đội theo tên').fill(name);
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
}

async function fillTypedPartner(page: Page, name: string) {
  const box = disclosure(page);
  await box.getByLabel(/^Họ và tên/).fill(name);
  await box.getByLabel(/^Ngày sinh/).fill(BIRTH);
  await box.getByLabel(/^Câu lạc bộ/).fill('CLB đồng đội');
}

test.describe('doubles partner without a profile (real API and database)', () => {
  test.afterEach(async ({ reg, visitor }) => { await reg.dropClaims(visitor.id); });

  test('disclosure: hidden for singles, gate needs the fields and the consent, gender is locked for men doubles, axe clean', async ({ page, reg, visitor, cms }, testInfo) => {
    await openDoublesForm(cms, page, reg, visitor, 'single');
    await expect(disclosure(page)).toHaveCount(1);
    await expect(disclosure(page)).toHaveJSProperty('open', false);
    await disclosure(page).getByText(TOGGLE).click();
    await expect(disclosure(page)).toHaveJSProperty('open', true);
    await expect(disclosure(page).getByRole('group', { name: 'Đồng đội', exact: true })).toBeVisible();
    await expect(disclosure(page).getByText('Thông tin này chỉ BTC xem để tạo hồ sơ. Hồ sơ mới không công khai.')).toBeVisible();

    const name = `Mới Về ${reg.tag}`;
    await expect(submit(page)).toBeDisabled();
    await fillTypedPartner(page, name);
    await expect(submit(page)).toBeDisabled();
    const men = disclosure(page).getByLabel('Nam', { exact: true });
    await expect(men).toBeChecked();
    await expect(men).toBeDisabled();
    await expect(disclosure(page).getByLabel('Nữ', { exact: true })).toBeDisabled();
    await disclosure(page).getByLabel(CONSENT).check();
    await expect(submit(page)).toBeEnabled();
    await disclosure(page).getByLabel(CONSENT).uncheck();
    await expect(submit(page)).toBeDisabled();
    await disclosure(page).getByLabel(CONSENT).check();

    if (testInfo.project.name === 'mobile') expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'register page overflows 390px').toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);

    await page.getByLabel('Nội dung thi đấu').selectOption(reg.subEvents.MS.id);
    await expect(disclosure(page)).toHaveCount(0);
    await expect(submit(page)).toBeEnabled();
  });

  test('typed partner: the card shows "(chờ BTC tạo hồ sơ)", one player is posted, gender and birth date are never echoed', async ({ page, reg, visitor, cms }, testInfo) => {
    const posted: string[] = [];
    page.on('request', (request) => { if (request.method() === 'POST' && request.postData()?.includes('partnerFullName')) posted.push(request.postData() ?? ''); });
    await openDoublesForm(cms, page, reg, visitor, 'locker');
    const name = `Mới Về ${reg.tag}`;
    await disclosure(page).getByText(TOGGLE).click();
    await fillTypedPartner(page, name);
    await disclosure(page).getByLabel(CONSENT).check();
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);

    const registration = card(page, reg.eventName);
    await expect(registration).toContainText(`${reg.players.locker.publicName} / ${name} (chờ BTC tạo hồ sơ)`);
    await expect(registration).toContainText('Chờ duyệt');
    for (const text of [BIRTH, '09/03/2008', '2008']) await expect(page.locator('body')).not.toContainText(text);
    expect(posted).toHaveLength(1);
    expect(posted[0]).not.toContain('partnerId');
    expect(posted[0]).toContain('partnerConsent');

    const row = await cms.db.registration.findFirstOrThrow({ where: { registrantId: visitor.id } });
    expect(row.playerAId).toBe(reg.players.locker.id);
    expect(row.playerBId).toBeNull();
    expect(row.partnerFullName).toBe(name);
    expect(row.partnerGender).toBe('MALE');
    expect(row.partnerBirthDate?.toISOString().slice(0, 10)).toBe(BIRTH);
    expect(row.partnerClub).toBe('CLB đồng đội');
    expect(row.flags).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PROPOSED_PARTNER' })]));

    if (testInfo.project.name === 'mobile') expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'account overflows 390px').toBe(true);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  });

  test('opening the disclosure drops a picked partner; a failed submit keeps the consent tick', async ({ page, reg, visitor, cms }) => {
    await openDoublesForm(cms, page, reg, visitor, 'single');
    await searchPartner(page, reg.players.mate.publicName);
    await page.getByRole('button', { name: /^Chọn đồng đội/ }).click();
    await expect(page.getByText(`Đồng đội đã chọn: ${reg.players.mate.publicName}`)).toBeVisible();
    await disclosure(page).getByText(TOGGLE).click();
    await expect(page.getByText('Đồng đội đã chọn')).toHaveCount(0);
    await expect(submit(page)).toBeDisabled();

    const name = `Mới Về ${reg.tag}`;
    await fillTypedPartner(page, name);
    await disclosure(page).getByLabel(CONSENT).check();
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);

    // The same sub-event again: the API refuses, and React's form reset must not untick the controlled consent.
    await page.goto(`/vi/account/register/${reg.slug}`);
    await page.getByLabel('Nội dung thi đấu').selectOption(reg.subEvents.MD.id);
    await disclosure(page).getByText(TOGGLE).click();
    await fillTypedPartner(page, name);
    await disclosure(page).getByLabel(CONSENT).check();
    await submit(page).click();
    await expect(page.getByText('Bạn đã đăng ký nội dung này rồi.')).toBeVisible();
    await expect(disclosure(page).getByLabel(CONSENT)).toBeChecked();
    await expect(disclosure(page).getByLabel(/^Họ và tên/)).toHaveValue(name);
    await expect(submit(page)).toBeEnabled();
  });

  test('text the API refuses says so on the field, not that the length is wrong (partner and new-profile fields)', async ({ page, reg, visitor, cms }) => {
    const UNSAFE = 'Trần\u202eVăn Mới';
    const UNSAFE_MESSAGE = 'Chứa ký tự không hợp lệ.';
    const LENGTH_MESSAGE = /từ 2 đến 120 ký tự|quá dài/;
    await openDoublesForm(cms, page, reg, visitor, 'single');
    await disclosure(page).getByText(TOGGLE).click();
    await fillTypedPartner(page, UNSAFE);
    await disclosure(page).getByLabel(/^Câu lạc bộ/).fill('CLB\u202e');
    await expect(disclosure(page).getByText(UNSAFE_MESSAGE)).toHaveCount(2);
    await expect(disclosure(page).getByText(LENGTH_MESSAGE)).toHaveCount(0);
    await expect(submit(page)).toBeDisabled();

    await page.goto('/vi/account');
    await page.getByText('Không tìm thấy hồ sơ? Gửi thông tin VĐV mới').click();
    const form = page.locator('details').filter({ hasText: 'Thông tin VĐV mới' });
    await form.getByLabel(/^Họ và tên/).fill(UNSAFE);
    await expect(form.getByText(UNSAFE_MESSAGE)).toBeVisible();
    await expect(form.getByText(LENGTH_MESSAGE)).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Gửi thông tin', exact: true })).toBeDisabled();
  });

  test('a search that finds nobody opens the disclosure; picking a found partner closes it and drops the typed data', async ({ page, reg, visitor, cms }) => {
    const posted: string[] = [];
    page.on('request', (request) => { if (request.method() === 'POST' && request.postData()?.includes('partnerId')) posted.push(request.postData() ?? ''); });
    await openDoublesForm(cms, page, reg, visitor, 'viewer');
    await searchPartner(page, `Không Ai ${reg.tag}`);
    await expect(page.getByText('Không tìm thấy VĐV phù hợp.')).toBeVisible();
    await expect(disclosure(page)).toHaveJSProperty('open', true);
    await disclosure(page).getByLabel(/^Họ và tên/).fill('Nhập dở dang');

    await searchPartner(page, reg.players.mate.publicName);
    await page.getByRole('button', { name: /^Chọn đồng đội/ }).click();
    await expect(page.getByText(`Đồng đội đã chọn: ${reg.players.mate.publicName}`)).toBeVisible();
    await expect(disclosure(page)).toHaveJSProperty('open', false);
    await expect(submit(page)).toBeEnabled();
    await submit(page).click();
    await expect(page).toHaveURL(/\/vi\/account\?registered=1/);
    expect(posted).toHaveLength(1);
    expect(posted[0]).not.toContain('partnerFullName');
    expect(posted[0]).not.toContain('Nhập dở dang');
    await expect(card(page, reg.eventName)).not.toContainText('chờ BTC tạo hồ sơ');
  });
});
