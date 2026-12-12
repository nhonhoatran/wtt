import { expect } from '../../client/node_modules/@playwright/test/index.mjs';
import { IDS } from './umpire-smoke-fixture.mjs';
import { addPoint, backToList, button, discard, editPointGame, login, openMatch, queueRecords, signOut, synced } from './umpire-smoke-support.mjs';

export async function queueFlow(page, fixture, check) {
  await openMatch(page, 102); await synced(page);
  fixture.lostAck.add(IDS.point);
  await addPoint(page).click();
  await expect.poll(() => fixture.live(IDS.point).lastSeq).toBe(1);
  await synced(page);
  expect(fixture.pointWrites(IDS.point)).toHaveLength(1);
  expect(fixture.live(IDS.point).current.score1).toBe(1);
  check('POINT reconciles a committed point after a lost ACK without a duplicate write');

  fixture.offline.add(IDS.point); await addPoint(page).click();
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  const original = (await queueRecords(page))[0].items;
  await page.reload(); await login(page);
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  expect((await queueRecords(page))[0].items).toEqual(original);
  fixture.offline.delete(IDS.point); await button(page, 'Retry').click(); await synced(page);
  expect(fixture.pointWrites(IDS.point).at(-1).body.items).toEqual(original);
  expect(fixture.live(IDS.point).current.score1).toBe(2);
  check('POINT preserves offline operations across reload and explicit web-preview sign-in');

  fixture.offline.add(IDS.point); await addPoint(page, 2).click();
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  const accountItems = (await queueRecords(page))[0].items;
  await backToList(page); const readsOnLeave = fixture.readCount(IDS.point);
  await page.waitForTimeout(5500); expect(fixture.readCount(IDS.point)).toBe(readsOnLeave);
  check('Leaving a POINT screen stops its polling and pending transport');
  await signOut(page); await login(page, 'b', 'Temporary-B123!'); await openMatch(page, 103); await synced(page);
  await addPoint(page).click(); await synced(page);
  expect((await queueRecords(page))[0].items).toEqual(accountItems);
  expect(fixture.pointWrites(IDS.point)).toHaveLength(2);
  expect(fixture.live(IDS.other).current.score1).toBe(1);
  await backToList(page); await signOut(page); await login(page); await openMatch(page, 102);
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  fixture.offline.delete(IDS.point); await button(page, 'Retry').click(); await synced(page);
  expect(fixture.pointWrites(IDS.point).at(-1).body.items).toEqual(accountItems);
  check('Switching accounts isolates pending POINT actions and restores only their owner queue');

  fixture.offline.add(IDS.point); await addPoint(page).click();
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  fixture.foreignPoint(IDS.point); fixture.offline.delete(IDS.point);
  const writesBeforeConflict = fixture.pointWrites(IDS.point).length;
  await button(page, 'Retry').click();
  await expect(page.getByRole('alert').filter({ hasText: /Server scores have changed/ })).toBeVisible();
  await expect(addPoint(page)).toBeDisabled();
  expect(fixture.pointWrites(IDS.point)).toHaveLength(writesBeforeConflict);
  await discard(page); check('Foreign sequence changes hold original actions until explicit review and discard');

  fixture.offline.add(IDS.point); await addPoint(page).click();
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  const held = (await queueRecords(page))[0].items;
  fixture.matches.get(IDS.point).finishedAt = new Date().toISOString(); fixture.offline.delete(IDS.point);
  await button(page, 'Retry').click();
  await expect(page.getByRole('alert').filter({ hasText: /Held actions only resume/ })).toBeVisible();
  await expect(addPoint(page)).toBeDisabled();
  await expect(button(page, 'Review result')).toBeDisabled();
  await button(page, 'Cancel finish').click(); await button(page, 'Continue').click(); await synced(page);
  expect(fixture.pointWrites(IDS.point).at(-1).body.items).toEqual(held);
  check('A held finished queue cancels finish before sending its retained original keys');

  fixture.offline.add(IDS.point); await addPoint(page).click();
  await expect(page.getByText('Queued actions: 1', { exact: true })).toBeVisible();
  fixture.denied.add(IDS.point); fixture.offline.delete(IDS.point); await button(page, 'Retry').click();
  await expect(page.getByRole('alert').filter({ hasText: /no longer send points/ })).toBeVisible();
  await expect(addPoint(page)).toBeDisabled(); fixture.denied.delete(IDS.point); await button(page, 'Retry').click();
  await expect(page.getByRole('alert').filter({ hasText: /no longer send points/ })).toBeVisible();
  await discard(page); check('Assignment denial keeps pending actions paused after reassignment until explicit discard');

  await editPointGame(page, 11, 3); await editPointGame(page, 11, 5);
  await expect(addPoint(page)).toBeDisabled(); await expect(button(page, 'Review result')).toBeEnabled();
  await button(page, 'Review result').click(); await button(page, 'Confirm result').click();
  await expect.poll(() => fixture.matches.get(IDS.point).status).toBe('OFFICIAL');
  await expect(page.getByRole('heading', { name: 'Review before confirmation', exact: true })).toBeHidden();
  await expect(page.getByRole('alert').filter({ hasText: /read only/ })).toBeVisible();
  check('POINT score edits complete the match and use a separate result confirmation');
}
