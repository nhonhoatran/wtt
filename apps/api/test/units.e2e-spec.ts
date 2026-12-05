import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicPlayerSlug, type PublicPlayerProfile } from '@kamito/shared';
import { PublicPlayerProfileQuery } from '../src/modules/public-players/public-player-profile.query.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { addStint, cleanupUnits, createUnit, unitWorld, type UnitWorld } from './support/unit-fixtures.js';

describe('units catalog and player unit history (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let operator: string;
  let fx: Fixtures;
  const world: UnitWorld = unitWorld();
  const unit = (label: string, kind?: 'PROVINCE' | 'SECTOR' | 'CLUB') => createUnit(kit, admin, world, label, kind);
  const player = (label: string) => createPlayer(kit, admin, fx, { fullName: `Đơn vị ${label} ${fx.tag}`, gender: 'MALE' });
  const units = (id: string) => `${API}/players/${id}/units`;
  const stints = async (id: string) => (await kit.get(units(id), admin).expect(200)).body.data as { id: string; unit: { id: string }; fromDate: string; toDate: string | null; note: string | null }[];
  const audit = (action: string, entityId: string) => kit.prisma.auditLog.findMany({ where: { action, entityId } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    fx = await createEventFixtures(kit, admin, ['MS']);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    await cleanupFixtures(kit, fx);
    await cleanupUnits(kit, world);
    await kit.close();
  }, 120_000);

  it('creates, reads, filters, updates and audits a unit; a duplicate code is a 422 field error', async () => {
    const created = await unit('A1', 'CLUB');
    expect(created).toMatchObject({ code: `A1-${world.tag}`, kind: 'CLUB', nameEn: null });
    const list = await kit.get(`${API}/units?filter[kind]=CLUB&q=${world.tag}&pageSize=50`, admin).expect(200);
    expect(list.body.data.map((row: { id: string }) => row.id)).toContain(created.id);
    await kit.get(`${API}/units?filter[kind]=BOGUS`, admin).expect(400);

    const dup = await kit.write('post', `${API}/units`, admin, { code: created.code.toLowerCase(), name: 'Trùng', kind: 'CLUB' });
    expect(dup.status).toBe(422);
    expect(dup.body.error.fields.code).toBeTruthy();

    const updated = await kit.write('patch', `${API}/units/${created.id}`, admin, { nameEn: 'Club A1', isActive: false }).expect(200);
    expect(updated.body.data).toMatchObject({ nameEn: 'Club A1', isActive: false });
    expect((await audit('unit.create', created.id)).length).toBe(1);
    expect((await audit('unit.update', created.id)).length).toBe(1);
    await kit.get(`${API}/units/${created.id}`, operator).expect(200);
    await kit.write('post', `${API}/units`, operator, { code: 'NOPE', name: 'x', kind: 'CLUB' }).expect(403);
  });

  it('refuses to delete a unit that history, an entry or a team still uses (409 IN_USE) and deletes an unused one', async () => {
    const used = await unit('U1');
    const free = await unit('U2');
    const p = await player('xoa');
    await addStint(kit, admin, p.id, used.id, '2026-01-01');
    const blocked = await kit.write('delete', `${API}/units/${used.id}`, admin);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('IN_USE');
    await kit.write('delete', `${API}/units/${free.id}`, admin).expect(200);
    expect((await audit('unit.delete', free.id)).length).toBe(1);
    world.unitIds.splice(world.unitIds.indexOf(free.id), 1);
  });

  it('a transfer closes the open stint the day before and the current unit is the open row', async () => {
    const [a, b] = [await unit('T1'), await unit('T2')];
    const p = await player('chuyen');
    await addStint(kit, admin, p.id, a.id, '2026-01-01');
    const second = await kit.write('post', units(p.id), admin, { unitId: b.id, fromDate: '2026-06-15', note: 'Chuyển CLB' }).expect(201);
    expect(second.body.data).toMatchObject({ unit: { id: b.id }, fromDate: '2026-06-15', toDate: null, note: 'Chuyển CLB' });

    const rows = await stints(p.id);
    expect(rows.map((row) => [row.unit.id, row.fromDate, row.toDate])).toEqual([
      [b.id, '2026-06-15', null],
      [a.id, '2026-01-01', '2026-06-14'],
    ]);
    const detail = (await kit.get(`${API}/players/${p.id}`, admin).expect(200)).body.data;
    expect(detail.unit).toMatchObject({ id: b.id, code: b.code });
    const added = await audit('player.unit.add', p.id);
    expect(added).toHaveLength(2);
    expect(added.some((row) => (row.after as { closedAt?: string }).closedAt === '2026-06-14')).toBe(true);
  });

  it('refuses overlapping stints with 422 UNIT_STINT_OVERLAP and an inactive or unknown unit', async () => {
    const [a, b] = [await unit('O1'), await unit('O2')];
    const p = await player('trung');
    await addStint(kit, admin, p.id, a.id, '2026-03-01');
    for (const fromDate of ['2026-03-01', '2026-02-01']) {
      const res = await kit.write('post', units(p.id), admin, { unitId: b.id, fromDate });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('UNIT_STINT_OVERLAP');
    }
    await kit.write('post', units(p.id), admin, { unitId: b.id, fromDate: '2026-04-01' }).expect(201);
    // The closed stint ends 2026-03-31: a correction pushing it over the open one is refused.
    const closed = (await stints(p.id)).find((row) => row.toDate)!;
    const clash = await kit.write('patch', `${units(p.id)}/${closed.id}`, admin, { toDate: '2026-04-10' });
    expect(clash.status).toBe(422);
    expect(clash.body.error.code).toBe('UNIT_STINT_OVERLAP');
    const backwards = await kit.write('patch', `${units(p.id)}/${closed.id}`, admin, { toDate: '2026-02-01' });
    expect(backwards.status).toBe(422);
    expect(backwards.body.error.fields.toDate).toBeTruthy();

    const off = await unit('O3');
    await kit.write('patch', `${API}/units/${off.id}`, admin, { isActive: false }).expect(200);
    expect((await kit.write('post', units(p.id), admin, { unitId: off.id, fromDate: '2026-09-01' })).body.error.code).toBe('UNIT_INACTIVE');
    const missing = await kit.write('post', units(p.id), admin, { unitId: '00000000-0000-4000-8000-000000000000', fromDate: '2026-09-01' });
    expect(missing.body.error.code).toBe('UNIT_NOT_FOUND');
  });

  it('refuses a stint dated after today and a transfer to the unit the player already has', async () => {
    const [a, b] = [await unit('F1'), await unit('F2')];
    const p = await player('F');
    const stint = await addStint(kit, admin, p.id, a.id, '2026-01-01');
    const future = await kit.write('post', units(p.id), admin, { unitId: b.id, fromDate: '2999-01-01' });
    expect(future.status).toBe(422);
    expect(future.body.error.fields.fromDate).toContain('không được sau hôm nay');
    const sameUnit = await kit.write('post', units(p.id), admin, { unitId: a.id, fromDate: '2026-05-01' });
    expect(sameUnit.status).toBe(422);
    expect(sameUnit.body.error.fields.unitId).toBe('VĐV đang thuộc đơn vị này');
    const endsLater = await kit.write('patch', `${units(p.id)}/${stint.id}`, admin, { toDate: '2999-01-01' });
    expect(endsLater.status).toBe(422);
    expect(endsLater.body.error.fields.toDate).toContain('không được sau hôm nay');
    expect((await stints(p.id)).map((row) => [row.unit.id, row.toDate])).toEqual([[a.id, null]]);
  });

  it('corrects and deletes a stint with audit rows; an unknown stint is 404 UNIT_STINT_NOT_FOUND', async () => {
    const [a, b] = [await unit('C1'), await unit('C2')];
    const p = await player('sua');
    const stint = await addStint(kit, admin, p.id, a.id, '2026-02-01');
    const patched = await kit.write('patch', `${units(p.id)}/${stint.id}`, admin, { unitId: b.id, fromDate: '2026-02-02', note: 'Sửa' }).expect(200);
    expect(patched.body.data).toMatchObject({ unit: { id: b.id }, fromDate: '2026-02-02', note: 'Sửa' });
    expect(await audit('player.unit.update', p.id)).toHaveLength(1);
    await kit.write('delete', `${units(p.id)}/${stint.id}`, admin).expect(200);
    expect(await audit('player.unit.remove', p.id)).toHaveLength(1);
    expect(await stints(p.id)).toEqual([]);
    const gone = await kit.write('delete', `${units(p.id)}/${stint.id}`, admin);
    expect(gone.status).toBe(404);
    expect(gone.body.error.code).toBe('UNIT_STINT_NOT_FOUND');
    await kit.write('post', units(p.id), operator, { unitId: a.id, fromDate: '2026-01-01' }).expect(403);
  });

  it('the database refuses a second open stint (23505) and an end before the start (23514)', async () => {
    const [a, b] = [await unit('D1'), await unit('D2')];
    const p = await player('db');
    await kit.prisma.playerUnitHistory.create({ data: { playerId: p.id, unitId: a.id, fromDate: new Date('2026-01-01T00:00:00Z') } });
    await expect(kit.prisma.playerUnitHistory.create({ data: { playerId: p.id, unitId: b.id, fromDate: new Date('2026-02-01T00:00:00Z') } })).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      kit.prisma.playerUnitHistory.create({ data: { playerId: p.id, unitId: b.id, fromDate: new Date('2026-05-01T00:00:00Z'), toDate: new Date('2026-04-01T00:00:00Z') } }),
    ).rejects.toThrow(/PlayerUnitHistory_dates_check|23514/);
  });

  it('refuses stint writes on a merged player with 409 PLAYER_MERGED', async () => {
    const a = await unit('M1');
    const p = await player('gop');
    await kit.prisma.player.update({ where: { id: p.id }, data: { mergedIntoId: (await player('giu')).id, mergedAt: new Date(), isActive: false } });
    const res = await kit.write('post', units(p.id), admin, { unitId: a.id, fromDate: '2026-01-01' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PLAYER_MERGED');
  });

  it('merge moves non-overlapping stints to the kept profile and warns about those that stay', async () => {
    const [a, b, c] = [await unit('G1'), await unit('G2'), await unit('G3')];
    const [target, source] = [await player('giu2'), await player('bi-gop')];
    await addStint(kit, admin, target.id, a.id, '2024-01-01');
    await kit.write('post', units(target.id), admin, { unitId: b.id, fromDate: '2025-01-01' }).expect(201);
    const early = await addStint(kit, admin, source.id, c.id, '2020-01-01');
    await kit.write('patch', `${units(source.id)}/${early.id}`, admin, { toDate: '2020-12-31' }).expect(200);
    await kit.write('post', units(source.id), admin, { unitId: c.id, fromDate: '2024-06-01' }).expect(201);

    const res = await kit.write('post', `${API}/players/merge`, admin, { targetId: target.id, sourceId: source.id, reason: 'trùng hồ sơ' }).expect(200);
    expect(res.body.data.movedUnitStints).toBe(1);
    expect(res.body.warnings.some((w: string) => w.includes('đơn vị'))).toBe(true);
    expect((await stints(target.id)).map((row) => row.fromDate)).toEqual(['2025-01-01', '2024-01-01', '2020-01-01']);
    expect((await stints(source.id)).map((row) => row.fromDate)).toEqual(['2024-06-01']);
  });

  it('exposes the current unit and history on a public profile only, without ids or notes', async () => {
    const [a, b] = [await unit('P1'), await unit('P2')];
    const p = await player('cong-khai');
    await addStint(kit, admin, p.id, a.id, '2025-01-01');
    await kit.write('post', units(p.id), admin, { unitId: b.id, fromDate: '2026-03-01', note: 'ghi chú riêng' }).expect(201);
    const query = kit.app.get(PublicPlayerProfileQuery);
    const slug = publicPlayerSlug(p.id);
    expect(await query.profile(slug)).toBeNull();

    await kit.prisma.player.update({ where: { id: p.id }, data: { isPublicProfile: true } });
    const profile = (await query.profile(slug)) as PublicPlayerProfile;
    expect(profile.unit).toEqual({ code: b.code, name: b.name, nameEn: null });
    expect(profile.unitHistory.map((row) => [row.unit.code, row.fromDate, row.toDate])).toEqual([
      [b.code, '2026-03-01', null],
      [a.code, '2025-01-01', '2026-02-28'],
    ]);
    expect(JSON.stringify(profile)).not.toContain('ghi chú riêng');
    expect(JSON.stringify(profile.unitHistory)).not.toContain(b.id);

    await kit.prisma.player.update({ where: { id: p.id }, data: { isPublicProfile: false } });
    expect(await query.profile(slug)).toBeNull();
  });
});
