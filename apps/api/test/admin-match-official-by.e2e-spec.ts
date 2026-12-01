import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

describe('official result shows who confirmed it and when (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let confirmer: { id: string };
  let confirmerCookie: string;
  let sf: SchedulingFixture;

  const detail = async (id: string) => (await kit.get(`${API}/matches/${id}`, admin).expect(200)).body.data;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    confirmer = await kit.createUser({ role: 'RESULTS_OPERATOR' });
    confirmerCookie = await kit.signIn(confirmer as Awaited<ReturnType<typeof kit.createUser>>);
    sf = await createSchedulingFixture(kit, admin);
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    const ids = (sf?.singles ?? []).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: ids } } });
    await sf?.cleanup();
    await kit.close();
  }, 60_000);

  it('a match not yet official has no confirmer', async () => {
    const before = await detail(sf.singles[0]!.id);
    expect(before.officialBy).toBeNull();
    expect(before.officialAt).toBeNull();
  });

  it('after confirm the detail names the confirming user and the list item carries officialAt', async () => {
    const match = await detail(sf.singles[0]!.id);
    const games = Array.from({ length: Math.ceil(match.format.bestOf / 2) }, () => ({ score1: match.format.pointsPerGame, score2: 0 }));
    await kit.write('post', `${API}/matches/${match.id}/confirm`, confirmerCookie, { expectedVersion: match.version, resultType: 'NORMAL', games }).expect(200);
    const user = await kit.prisma.user.findUniqueOrThrow({ where: { id: confirmer.id }, select: { name: true } });

    const after = await detail(match.id);
    expect(after.status).toBe('OFFICIAL');
    expect(after.officialBy).toEqual({ name: user.name });
    expect(new Date(after.officialAt).toISOString()).toBe(after.officialAt);

    const list = await kit.get(`${API}/events/${sf.fx.eventId}/matches?pageSize=50`, admin).expect(200);
    const item = (list.body.data as { id: string; officialAt: string | null }[]).find((row) => row.id === match.id);
    expect(item?.officialAt).toBe(after.officialAt);
    const other = (list.body.data as { id: string; officialAt: string | null }[]).find((row) => row.id !== match.id);
    expect(other?.officialAt).toBeNull();
  });
});
