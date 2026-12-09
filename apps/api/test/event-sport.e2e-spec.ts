import { Sport } from '@kamito/db';
import { SPORTS } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { cleanupPublicWorld, publicGet, type PublicWorld, setupPublicWorld } from './support/public-api-kit.js';

describe('event sport field (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let world: PublicWorld;
  const eventUrl = () => `${API}/events/${world.fx.eventId}`;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    world = await setupPublicWorld(kit, cookie);
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupPublicWorld(kit, world);
    await kit.close();
  }, 60_000);

  it('keeps the Prisma enum and the shared SPORTS list in step', () => {
    expect(Object.values(Sport).sort()).toEqual([...SPORTS].sort());
  });

  it('defaults to TABLE_TENNIS and rejects a sport that does not exist', async () => {
    expect((await kit.get(eventUrl(), cookie).expect(200)).body.data.sport).toBe('TABLE_TENNIS');
    const bad = await kit.write('patch', eventUrl(), cookie, { sport: 'BADMINTON' });
    expect(bad.status).toBe(422);
    const ok = await kit.write('patch', eventUrl(), cookie, { sport: 'TABLE_TENNIS' }).expect(200);
    expect(ok.body.data.sport).toBe('TABLE_TENNIS');
  });

  it('shows the sport on the public event detail and on the match detail', async () => {
    const detail = (await publicGet(kit, world.secret, `events/${world.slug}`).expect(200)).body.data;
    expect(detail.sport).toBe('TABLE_TENNIS');
    const match = await kit.prisma.match.findFirstOrThrow({ where: { eventId: world.fx.eventId, status: 'OFFICIAL', resultType: 'NORMAL', drawId: world.wsDrawId } });
    const matchDetail = (await publicGet(kit, world.secret, `events/${world.slug}/matches/${match.matchNo}`).expect(200)).body.data;
    expect(matchDetail.event.sport).toBe('TABLE_TENNIS');
  });
});
