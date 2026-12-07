import type { PrismaClient } from '../../../../packages/db/dist/index.js';
import { expect, test } from './support/content-fixture';
import { createBoardWorld, revalidateEvent, type BoardWorld } from './support/matchday-board-world';

let seeded: BoardWorld;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ cms, world }) => {
  seeded = await createBoardWorld(cms, world);
  const match = await cms.db.match.findUniqueOrThrow({ where: { id: seeded.liveId } });
  await cms.db.event.update({ where: { slug: seeded.slug }, data: { liveScoringMode: 'POINT' } });
  await cms.db.match.update({ where: { id: match.id }, data: { status: 'LIVE', startedAt: new Date() } });
  // Game 1 so far: 3-1 for side 1 (three taps for side 1, one for side 2).
  await addPoints(cms.db, seeded.liveId, 0, [1, 1, 2, 1]);
  await revalidateEvent(seeded.slug, [seeded.liveNo]);
});
test.afterAll(async () => { await seeded?.cleanup(); });

async function addPoints(db: PrismaClient, matchId: string, afterSeq: number, sides: (1 | 2)[]): Promise<void> {
  await db.matchPoint.createMany({ data: sides.map((side, index) => ({ matchId, seq: afterSeq + index + 1, gameNo: 1, kind: 'POINT' as const, side, clientKey: `e2e-${afterSeq + index + 1}` })) });
}

test('a LIVE point-scored match shows its current game and follows the umpire without a reload', async ({ page, cms }) => {
  await page.goto(`/vi/events/${seeded.slug}/matches/${seeded.liveNo}`);
  const block = page.getByTestId('live-point-score');
  await expect(block).toBeVisible();
  await expect(block).toContainText('Ván 1');
  await expect(block.locator('[aria-live="polite"]')).toContainText('3 đến 1');
  await page.evaluate(() => { (window as unknown as { keep: string }).keep = 'same document'; });

  await addPoints(cms.db, seeded.liveId, 4, [2]);
  // 2 s shared cache + a 3 s (+-20 %) poll.
  await expect(block.locator('[aria-live="polite"]')).toContainText('3 đến 2', { timeout: 15_000 });
  expect(await page.evaluate(() => (window as unknown as { keep?: string }).keep)).toBe('same document');
});

test('a GAME-mode match renders no block and makes no live request', async ({ page, cms }) => {
  await cms.db.event.update({ where: { slug: seeded.slug }, data: { liveScoringMode: 'GAME' } });
  await revalidateEvent(seeded.slug, [seeded.liveNo]);
  // The server side read is cached for 2 s.
  await page.waitForTimeout(2500);
  const polled: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/api/live/')) polled.push(request.url()); });
  await page.goto(`/vi/events/${seeded.slug}/matches/${seeded.liveNo}`);
  await expect(page.locator('#content h1').first()).toBeVisible();
  await expect(page.getByTestId('live-point-score')).toHaveCount(0);
  await page.waitForTimeout(4500);
  expect(polled).toEqual([]);
});

test('the live route validates its parameters', async ({ request }) => {
  expect((await request.get('/api/live/not%20a%20slug/1')).status()).toBe(404);
  expect((await request.get(`/api/live/${seeded.slug}/abc`)).status()).toBe(404);
  const answer = await request.get(`/api/live/${seeded.slug}/${seeded.liveNo}`);
  expect(answer.status()).toBe(200);
  expect(answer.headers()['cache-control']).toBe('no-store');
});
