import { expect } from '../../client/node_modules/@playwright/test/index.mjs';
import { IDS, PEOPLE } from './umpire-smoke-fixture.mjs';

export const button = (page, name) => page.getByRole('button', { name, exact: true });
export async function login(page, actor = 'a', password = 'Permanent-A123!') {
  await page.getByLabel('Email', { exact: true }).fill(`${actor}@umpire.test`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Sign in').click();
}
export async function signOut(page) {
  await button(page, 'Sign out').click(); await button(page, 'Continue').click();
  await expect(button(page, 'Sign in')).toBeVisible();
}
export async function openMatch(page, number) {
  await page.getByRole('link', { name: new RegExp(`#${number} ·`) }).click();
  await expect(page.getByRole('heading', { name: `Match #${number}`, exact: true })).toBeVisible();
}
export async function backToList(page) {
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Assigned matches', exact: true })).toBeVisible();
}
export const addPoint = (page, side = 1) => button(page, `Add point for ${PEOPLE[side - 1]}`);
export async function synced(page) { await expect(page.getByText('Points are synced', { exact: true })).toBeVisible(); }
export async function queueRecords(page, actor = IDS.a, id = IDS.point) {
  return page.evaluate(({ actorId, matchId }) => Object.entries(localStorage)
    .filter(([key]) => key.includes('vttf.mobile.umpire.v1:') && key.includes(actorId) && key.includes(matchId))
    .map(([, raw]) => JSON.parse(raw)), { actorId: actor, matchId: id });
}
export async function discard(page) {
  await button(page, 'Discard held actions').click();
  await expect(page.getByRole('heading', { name: 'Discard unreconciled actions?', exact: true })).toBeVisible();
  await button(page, 'Continue').click();
  await synced(page);
}
export async function editPointGame(page, score1, score2) {
  await button(page, 'Edit current game').click();
  await page.getByLabel('Side 1 score', { exact: true }).fill(String(score1));
  await page.getByLabel('Side 2 score', { exact: true }).fill(String(score2));
  await button(page, 'Save score edit').click(); await synced(page);
}
