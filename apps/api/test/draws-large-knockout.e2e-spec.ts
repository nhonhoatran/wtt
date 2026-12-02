import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';

/** More than 128 entries make a 256 bracket: 255 matches, so the 200-row insert chunks split the link graph. */
describe('large knockout generation (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let subEventId: string;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS']);
    subEventId = fx.subEvents.MS!;
    await new DrawFixtureKit(kit, adminCookie, fx).addEntries(subEventId, 0, 129, { seeds: 16 });
  }, 180_000);

  afterAll(async () => {
    if (kit) {
      await kit.prisma.draw.deleteMany({ where: { subEventId: { in: Object.values(fx?.subEvents ?? {}) } } });
      await kit.prisma.eventMatchCounter.deleteMany({ where: { eventId: fx?.eventId } });
      await cleanupFixtures(kit, fx);
      await kit.close();
    }
  }, 60_000);

  it('generates a 256 bracket with every advance link stored across insert chunks', async () => {
    const res = await kit.write('post', `${API}/sub-events/${subEventId}/draws`, adminCookie, { kind: 'MAIN' }).expect(201);
    expect(res.body.data).toMatchObject({ size: 256, matchCount: 255 });

    const matches = await kit.prisma.match.findMany({ where: { drawId: res.body.data.id }, select: { id: true, matchNo: true, nextMatchId: true, nextMatchSide: true } });
    expect(matches).toHaveLength(255);
    expect(new Set(matches.map((m) => m.matchNo)).size).toBe(255);
    expect(matches.filter((m) => m.nextMatchId === null)).toHaveLength(1);
    const ids = new Set(matches.map((m) => m.id));
    for (const m of matches) if (m.nextMatchId) expect(ids.has(m.nextMatchId) && [1, 2].includes(m.nextMatchSide ?? 0)).toBe(true);
  }, 120_000);
});
