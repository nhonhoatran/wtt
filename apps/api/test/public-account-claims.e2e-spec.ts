import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { createEventFixtures, cleanupFixtures, type Fixtures } from './support/entries-fixtures.js';
import { seedPlayer } from './support/import-test-kit.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const word = () => Array.from(randomUUID().replace(/[^0-9a-f]/g, '').slice(0, 8), (c) => LETTERS[parseInt(c, 16) % 26]).join('');

describe('public account: player lookup and profile claims (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let fx: Fixtures;
  const tag = word();
  const visitors: Visitor[] = [];
  const playerIds: string[] = [];
  const mine = async (label: string) => { const v = await kit.visitor(label); visitors.push(v); return v; };
  const player = async (name: string, extra: Parameters<typeof seedPlayer>[3] & { isPublicProfile?: boolean; publicDisplayName?: string; isActive?: boolean } = {}) => {
    const { isPublicProfile, publicDisplayName, isActive, ...rest } = extra;
    const row = await seedPlayer(kit.prisma, tag, name, rest);
    playerIds.push(row.id);
    fx.playerIds.push(row.id);
    return kit.prisma.player.update({ where: { id: row.id }, data: { isPublicProfile: isPublicProfile ?? true, publicDisplayName, isActive } });
  };
  const lookup = (q: string, v: Visitor) => kit.get(`players/lookup?q=${encodeURIComponent(q)}&purpose=claim`, v.cookie);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    fx = await createEventFixtures(kit.admin, await kit.adminCookie(), ['MS', 'MD', 'WD', 'XD']);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    const ids = visitors.map((v) => v.id);
    await kit.prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await cleanupAccountLinks(kit.prisma, { publicUserIds: ids });
    await cleanupFixtures(kit.admin, fx);
    await kit.close();
  }, 120_000);

  it('rejects calls without the SSR secret, session, or with an admin session', async () => {
    const v = await mine('auth');
    await kit.get('claims', v.cookie, { secret: null }).expect(403);
    await kit.get('claims').expect(401);
    await kit.get('claims', await kit.adminCookie()).expect(401);
    await kit.get('claims', v.cookie).expect(200);
    await kit.get('claims', 'kamito_public_session=bogus').expect(401);
  });

  it('validates lookup input', async () => {
    const v = await mine('val');
    await lookup('ab', v).expect(422);
    await kit.get('players/lookup?q=abcd&purpose=partner', v.cookie).expect(422);
    await kit.get(`players/lookup?q=abcd&purpose=partner&subEventId=${randomUUID()}`, v.cookie).expect(404);
  });

  it('finds visible players by public name only and exposes exactly id, name, club', async () => {
    const v = await mine('find');
    const legal = word();
    const alias = word();
    const aliased = await player(`Legal${legal}`, { publicDisplayName: `Alias ${alias}`, club: 'CLB Q' });
    const hidden = await player(`Hidden${word()}`, { isPublicProfile: false });
    const gone = await player(`Gone${word()}`, { isActive: false });
    const merged = await player(`Merged${word()}`);
    await kit.prisma.player.update({ where: { id: merged.id }, data: { mergedIntoId: aliased.id } });

    const byAlias = await lookup(`alias ${alias}`, v).expect(200);
    expect(byAlias.body.data).toEqual([{ id: aliased.id, name: `Alias ${alias}`, club: 'CLB Q' }]);
    expect((await lookup(`legal${legal}`, v).expect(200)).body.data).toEqual([]);
    for (const row of [hidden, gone, merged]) expect((await lookup(row.fullName.split(' ')[0]!, v).expect(200)).body.data).toEqual([]);
  });

  it('finds a never-public-profile player with a confirmed entry in a published event, and filters partners by sub-event gender', async () => {
    const v = await mine('entry');
    const man = await player(`Entryman${word()}`, { isPublicProfile: false, gender: 'MALE' });
    const woman = await player(`Entrywoman${word()}`, { isPublicProfile: true, gender: 'FEMALE' });
    const competitor = await kit.prisma.competitor.create({ data: { type: 'PLAYER', playerId: man.id, displayName: man.fullName } });
    await kit.prisma.entry.create({ data: { subEventId: fx.subEvents.MS!, competitorId: competitor.id, status: 'CONFIRMED' } });
    expect((await lookup(man.fullName, v).expect(200)).body.data).toEqual([]);
    await openEventForRegistration(kit.prisma, fx.eventId);
    expect((await lookup(man.fullName, v).expect(200)).body.data.map((r: { id: string }) => r.id)).toEqual([man.id]);

    const stem = `Entry`;
    const partner = (sub: string) => kit.get(`players/lookup?q=${stem}&purpose=partner&subEventId=${sub}`, v.cookie).expect(200);
    const men = (await partner(fx.subEvents.MD!)).body.data.map((r: { id: string }) => r.id);
    expect(men).not.toContain(woman.id);
    const women = (await partner(fx.subEvents.WD!)).body.data.map((r: { id: string }) => r.id);
    expect(women).toContain(woman.id);
    expect(women).not.toContain(man.id);
    const mixed = (await partner(fx.subEvents.XD!)).body.data.map((r: { id: string }) => r.id);
    expect(mixed).toEqual(expect.arrayContaining([man.id, woman.id]));
  });

  it('answers a partner lookup for an unpublished or cancelled event exactly like an unknown sub-event', async () => {
    const v = await mine('hiddenevent');
    const url = `players/lookup?q=abcd&purpose=partner&subEventId=${fx.subEvents.MD}`;
    await openEventForRegistration(kit.prisma, fx.eventId);
    await kit.get(url, v.cookie).expect(200);
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { publishStatus: 'DRAFT' } });
    try {
      expect((await kit.get(url, v.cookie).expect(404)).body.error.code).toBe('SUB_EVENT_NOT_FOUND');
    } finally {
      await kit.prisma.event.update({ where: { id: fx.eventId }, data: { publishStatus: 'PUBLISHED' } });
    }
    await kit.prisma.event.update({ where: { id: fx.eventId }, data: { isCancelled: true } });
    try {
      await kit.get(url, v.cookie).expect(404);
    } finally {
      await kit.prisma.event.update({ where: { id: fx.eventId }, data: { isCancelled: false } });
    }
  });

  it('creates a claim, audits it as PUBLIC_USER, and rejects duplicates, unknown ids and invisible players alike', async () => {
    const v = await mine('claim');
    const target = await player(`Claimme${word()}`);
    const hidden = await player(`Secret${word()}`, { isPublicProfile: false });
    const created = await kit.post('claims', { playerId: target.id, locale: 'vi' }, v.cookie).expect(201);
    expect(created.body.data).toMatchObject({ kind: 'CLAIM_EXISTING', status: 'PENDING', proposed: null, player: { id: target.id }, note: null, decidedAt: null });
    expect(Object.keys(created.body.data.player).sort()).toEqual(['club', 'id', 'name']);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: created.body.data.id, action: 'playerClaim.create' } });
    expect(audit).toMatchObject({ actorType: 'PUBLIC_USER', actorId: v.id });
    expect(audit.after).toEqual({ kind: 'CLAIM_EXISTING', playerId: target.id });

    const dup = await kit.post('claims', { playerId: target.id, locale: 'vi' }, v.cookie).expect(409);
    expect(dup.body.error.code).toBe('CLAIM_EXISTS');
    const unknown = await kit.post('claims', { playerId: randomUUID(), locale: 'vi' }, v.cookie).expect(404);
    const invisible = await kit.post('claims', { playerId: hidden.id, locale: 'vi' }, v.cookie).expect(404);
    expect(unknown.body.error.code).toBe('PLAYER_NOT_FOUND');
    expect(invisible.body).toEqual(unknown.body);
    await kit.post('claims', { playerId: 'nope', locale: 'vi' }, v.cookie).expect(422);
    expect((await kit.get('claims', v.cookie).expect(200)).body.data.map((c: { id: string }) => c.id)).toEqual([created.body.data.id]);
  });

  it('caps pending claims at 5 and lets two users hold pending claims on one player without leaking', async () => {
    const [a, b] = [await mine('cap-a'), await mine('cap-b')];
    const shared = await player(`Shared${word()}`);
    for (let i = 0; i < 5; i++) {
      const p = await player(`Capped${word()}`);
      await kit.post('claims', { playerId: p.id, locale: 'en' }, a.cookie).expect(201);
    }
    const extra = await player(`Over${word()}`);
    expect((await kit.post('claims', { playerId: extra.id, locale: 'vi' }, a.cookie).expect(409)).body.error.code).toBe('CLAIM_LIMIT');
    await createClaim(kit.prisma, { publicUserId: a.id, playerId: shared.id, status: 'REJECTED' });
    await kit.post('claims', { playerId: shared.id, locale: 'vi' }, b.cookie).expect(201);
    await createClaim(kit.prisma, { publicUserId: a.id, playerId: extra.id, status: 'APPROVED' });
    await kit.post('claims', { playerId: extra.id, locale: 'vi' }, b.cookie).expect(201);
    const listB = (await kit.get('claims', b.cookie).expect(200)).body.data as { player: { id: string } }[];
    expect(listB.map((c) => c.player.id).sort()).toEqual([extra.id, shared.id].sort());
  });

  it('records a new-profile proposal without creating a player or leaking it', async () => {
    const [a, b] = [await mine('np-a'), await mine('np-b')];
    const name = `Newbie ${word()}`;
    const before = await kit.prisma.player.count();
    const body = { fullName: `  ${name.toUpperCase()}  `, gender: 'FEMALE', birthDate: '2012-03-04', club: 'CLB N', locale: 'vi' };
    const res = await kit.post('claims/new-profile', body, a.cookie).expect(201);
    expect(res.body.data).toMatchObject({ kind: 'NEW_PROFILE', status: 'PENDING', player: null, proposed: { gender: 'FEMALE', birthDate: '2012-03-04', club: 'CLB N' } });
    expect(await kit.prisma.player.count()).toBe(before);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.body.data.id } });
    expect(audit).toMatchObject({ actorType: 'PUBLIC_USER', after: { kind: 'NEW_PROFILE' } });
    expect(JSON.stringify(audit.after)).not.toMatch(/2012|newbie/i);
    expect((await kit.post('claims/new-profile', body, a.cookie).expect(409)).body.error.code).toBe('CLAIM_EXISTS');
    expect((await kit.get('claims', b.cookie).expect(200)).body.data).toEqual([]);
    expect((await lookup(name, b).expect(200)).body.data).toEqual([]);
  });

  it('validates new-profile input', async () => {
    const v = await mine('np-val');
    const ok = { fullName: `Valid ${word()}`, gender: 'MALE', birthDate: '2011-01-01', locale: 'vi' };
    await kit.post('claims/new-profile', { ...ok, birthDate: '2010-02-30' }, v.cookie).expect(422);
    await kit.post('claims/new-profile', { ...ok, birthDate: '2999-01-01' }, v.cookie).expect(422);
    await kit.post('claims/new-profile', { ...ok, birthDate: '1899-12-31' }, v.cookie).expect(422);
    await kit.post('claims/new-profile', { ...ok, gender: undefined }, v.cookie).expect(422);
    await kit.post('claims/new-profile', { ...ok, fullName: 'x' }, v.cookie).expect(422);
  });

  it('caps pending new profiles at 5 exactly under parallel submits, separately from claims', async () => {
    const v = await mine('np-cap');
    const target = await player(`Other${word()}`);
    await kit.post('claims', { playerId: target.id, locale: 'vi' }, v.cookie).expect(201);
    const submit = (i: number) => kit.post('claims/new-profile', { fullName: `Parallel ${word()} ${i}`, gender: 'MALE', birthDate: '2013-05-06', locale: 'vi' }, v.cookie);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => submit(i)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    const limited = results.filter((r) => r.status === 409);
    expect(limited).toHaveLength(1);
    expect(limited[0]!.body.error.code).toBe('CLAIM_LIMIT');
    expect(await kit.prisma.playerClaim.count({ where: { publicUserId: v.id, kind: 'NEW_PROFILE' } })).toBe(5);
  });

  it('rate limits lookups per account with Retry-After', async () => {
    await kit.auth.setSetting('publicAccount.lookup.userMaxRequests', 10);
    const v = await mine('rate');
    for (let i = 0; i < 10; i++) await lookup('zzzz', v).expect(200);
    const limited = await lookup('zzzz', v).expect(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });
});
