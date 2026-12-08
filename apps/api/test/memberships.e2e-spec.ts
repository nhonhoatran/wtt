import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API } from './support/entries-fixtures.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { MembershipWorld } from './support/membership-world.js';

const YEAR = 2031;
const URL = `${API}/memberships`;

describe('admin memberships (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let operatorCookie: string;
  let world: MembershipWorld;

  const post = (path: string, body: object, cookie = adminCookie) => kit.write('post', `${URL}/${path}`, cookie, body);
  const list = (query: string, cookie = adminCookie) => kit.get(`${URL}?year=${YEAR}&${query}`, cookie);
  const audits = (action: string, entityId: string) => kit.prisma.auditLog.count({ where: { action, entityId } });
  const rowOf = (playerId: string) => kit.prisma.membership.findUnique({ where: { playerId_year: { playerId, year: YEAR } } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    world = await MembershipWorld.start(kit, adminCookie);
    await world.setFee(100_000);
  }, 120_000);

  afterAll(async () => {
    await world?.close();
    await kit?.close();
  });

  it('lists NONE, PENDING, PAID and WAIVED with the status filter and the name search', async () => {
    const [a, b, c, d] = [await world.player('L1'), await world.player('L2'), await world.player('L3'), await world.player('L4')];
    await post('paid', { playerId: b.id, year: YEAR, paidAt: '2026-03-05' }).expect(200);
    await post('waive', { playerId: c.id, year: YEAR, note: 'Đội tuyển quốc gia' }).expect(200);
    await post('paid', { playerId: d.id, year: YEAR }).expect(200);
    await post('undo', { playerId: d.id, year: YEAR }).expect(200);

    const all = await list(`q=${world.fx.tag}`).expect(200);
    const byId = new Map<string, { status: string; amountVnd: number | null; paidAt: string | null; note: string | null }>(all.body.data.map((row: { playerId: string }) => [row.playerId, row]));
    expect(all.body.year).toBe(YEAR);
    expect(all.body.total).toBe(4);
    expect(byId.get(a.id)).toMatchObject({ status: 'NONE', amountVnd: null });
    expect(byId.get(b.id)).toMatchObject({ status: 'PAID', amountVnd: 100_000 });
    expect(byId.get(b.id)!.paidAt).toMatch(/^2026-03-05T12:00:00/);
    expect(byId.get(c.id)).toMatchObject({ status: 'WAIVED', note: 'Đội tuyển quốc gia' });
    expect(byId.get(d.id)).toMatchObject({ status: 'PENDING', paidAt: null, note: null });

    for (const [status, expected] of [['NONE', [a.id]], ['PAID', [b.id]], ['WAIVED', [c.id]], ['PENDING', [d.id]]] as const) {
      const res = await list(`q=${world.fx.tag}&filter[status]=${status}`).expect(200);
      expect(res.body.data.map((row: { playerId: string }) => row.playerId)).toEqual(expected);
    }
    await list('filter[status]=BOGUS').expect(400);
    // Another year starts empty for everyone.
    const other = await kit.get(`${URL}?year=${YEAR + 1}&q=${world.fx.tag}&filter[status]=NONE`, adminCookie).expect(200);
    expect(other.body.total).toBe(4);
  });

  it('mark paid is idempotent, audited once, even under concurrency; the amount stays the first snapshot', async () => {
    const p = await world.player('P1');
    const results = await Promise.all([1, 2, 3].map(() => post('paid', { playerId: p.id, year: YEAR })));
    expect(results.map((res) => res.status)).toEqual([200, 200, 200]);
    const row = (await rowOf(p.id))!;
    expect(row).toMatchObject({ status: 'PAID', amountVnd: 100_000 });
    expect(row.confirmedById).toBeTruthy();
    expect(await audits('membership.paid', row.id)).toBe(1);
    await world.setFee(150_000);
    await post('paid', { playerId: p.id, year: YEAR }).expect(200);
    expect((await rowOf(p.id))!.amountVnd).toBe(100_000);
    await world.setFee(100_000);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'membership.paid', entityId: row.id } });
    expect(audit.after).toMatchObject({ playerId: p.id, year: YEAR, amountVnd: 100_000 });
  });

  it('waive needs a note, a decided row needs undo first, and undo returns to PENDING (idempotent, none when there is no row)', async () => {
    const p = await world.player('W1');
    await post('waive', { playerId: p.id, year: YEAR }).expect(422);
    await post('waive', { playerId: p.id, year: YEAR, note: 'ab' }).expect(422);
    expect(await rowOf(p.id)).toBeNull();
    await post('undo', { playerId: p.id, year: YEAR }).expect(200);
    expect(await rowOf(p.id)).toBeNull();
    await post('paid', { playerId: p.id, year: YEAR }).expect(200);
    const refused = await post('waive', { playerId: p.id, year: YEAR, note: 'Miễn theo quyết định BTC' }).expect(409);
    expect(refused.body.error.code).toBe('MEMBERSHIP_DECIDED');
    expect((await rowOf(p.id))!.status).toBe('PAID');
    await post('undo', { playerId: p.id, year: YEAR }).expect(200);
    const waived = await post('waive', { playerId: p.id, year: YEAR, note: 'Miễn theo quyết định BTC' }).expect(200);
    expect(waived.body.data).toMatchObject({ status: 'WAIVED', paidAt: null });
    await post('undo', { playerId: p.id, year: YEAR }).expect(200);
    const again = await post('undo', { playerId: p.id, year: YEAR }).expect(200);
    expect(again.body.data.status).toBe('PENDING');
    const row = (await rowOf(p.id))!;
    expect(row).toMatchObject({ status: 'PENDING', paidAt: null, confirmedById: null, note: null });
    expect(await audits('membership.undo', row.id)).toBe(2);
    expect(await audits('membership.waive', row.id)).toBe(1);
    // The audit keeps the payment facts it replaces.
    const undo = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'membership.undo', entityId: row.id }, orderBy: { createdAt: 'desc' } });
    expect(undo.before).toMatchObject({ status: 'WAIVED', note: 'Miễn theo quyết định BTC', amountVnd: 100_000, paymentCode: null });
    expect(undo.after).toMatchObject({ status: 'PENDING', note: null });
  });

  it('refuses a far-future paid date, bad years and unknown or merged players', async () => {
    const p = await world.player('V1');
    await post('paid', { playerId: p.id, year: YEAR, paidAt: '2099-01-01' }).expect(422);
    await post('paid', { playerId: p.id, year: 1999 }).expect(422);
    await post('paid', { playerId: '00000000-0000-4000-8000-000000000000', year: YEAR }).expect(404);
    const target = await world.player('V2');
    await kit.prisma.player.update({ where: { id: p.id }, data: { mergedIntoId: target.id, mergedAt: new Date(), isActive: false } });
    expect((await post('paid', { playerId: p.id, year: YEAR }).expect(409)).body.error.code).toBe('PLAYER_MERGED');
    await kit.prisma.player.update({ where: { id: p.id }, data: { mergedIntoId: null, mergedAt: null, isActive: true } });
  });

  it('bulk marks many players once, counts repeats as unchanged, is all-or-nothing and capped at 200', async () => {
    const players = [await world.player('B1'), await world.player('B2'), await world.player('B3')];
    const ids = players.map((p) => p.id);
    const first = await post('bulk', { year: YEAR, action: 'PAID', playerIds: [...ids, ids[0]] }).expect(200);
    expect(first.body.data).toEqual({ changed: 3, unchanged: 0, skipped: 0 });
    const repeat = await post('bulk', { year: YEAR, action: 'PAID', playerIds: ids }).expect(200);
    expect(repeat.body.data).toEqual({ changed: 0, unchanged: 3, skipped: 0 });
    expect(await kit.prisma.membership.count({ where: { playerId: { in: ids }, status: 'PAID' } })).toBe(3);
    const fresh = await world.player('B4');
    await post('bulk', { year: YEAR, action: 'WAIVED', playerIds: [fresh.id, '00000000-0000-4000-8000-000000000000'], note: 'Đội tuyển' }).expect(404);
    expect(await rowOf(fresh.id)).toBeNull();
    await post('bulk', { year: YEAR, action: 'WAIVED', playerIds: [fresh.id] }).expect(422);
    await post('bulk', { year: YEAR, action: 'PAID', playerIds: Array.from({ length: 201 }, () => fresh.id) }).expect(422);
  });

  it('a repeat with another typed day is refused, the first day stays; a future day is 422', async () => {
    const p = await world.player('D1');
    await post('paid', { playerId: p.id, year: YEAR, paidAt: '2026-03-05' }).expect(200);
    await post('paid', { playerId: p.id, year: YEAR, paidAt: '2026-03-05' }).expect(200);
    expect((await post('paid', { playerId: p.id, year: YEAR, paidAt: '2026-03-06' }).expect(409)).body.error.code).toBe('MEMBERSHIP_DECIDED');
    await post('paid', { playerId: p.id, year: YEAR }).expect(200);
    expect((await rowOf(p.id))!.paidAt!.toISOString()).toBe('2026-03-05T12:00:00.000Z');
    const q = await world.player('D2');
    await post('paid', { playerId: q.id, year: YEAR, paidAt: '2099-01-01' }).expect(422);
  });

  it('bulk leaves rows decided the other way alone and reports them as skipped; audit rows carry full snapshots', async () => {
    const [paid, none] = [await world.player('S1'), await world.player('S2')];
    await post('paid', { playerId: paid.id, year: YEAR, paidAt: '2026-02-01' }).expect(200);
    const res = await post('bulk', { year: YEAR, action: 'WAIVED', playerIds: [paid.id, none.id], note: 'Đội tuyển' }).expect(200);
    expect(res.body.data).toEqual({ changed: 1, unchanged: 0, skipped: 1 });
    expect(await rowOf(paid.id)).toMatchObject({ status: 'PAID' });
    expect(await rowOf(none.id)).toMatchObject({ status: 'WAIVED' });
    const row = (await rowOf(none.id))!;
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'membership.waive', entityId: row.id } });
    expect(audit.before).toMatchObject({ status: 'NONE', paymentCode: null });
    expect(audit.after).toMatchObject({ status: 'WAIVED', note: 'Đội tuyển', amountVnd: 100_000 });
  });

  it('a code search ignores the selected year and answers with the year the code belongs to; NONE plus a code is empty', async () => {
    const p = await world.player('C1');
    await post('undo', { playerId: p.id, year: YEAR }).expect(200);
    const row = await kit.prisma.membership.create({ data: { playerId: p.id, year: YEAR - 1, amountVnd: 100_000, status: 'PENDING', paymentCode: 'KMTHV2345AB' } });
    const hit = await kit.get(`${URL}?year=${YEAR}&filter[code]=${row.paymentCode}`, adminCookie).expect(200);
    expect(hit.body.year).toBe(YEAR - 1);
    expect(hit.body.data).toHaveLength(1);
    expect(hit.body.data[0]).toMatchObject({ playerId: p.id, year: YEAR - 1, status: 'PENDING', paymentCode: 'KMTHV2345AB', feeVnd: 100_000 });
    const none = await kit.get(`${URL}?year=${YEAR}&filter[code]=${row.paymentCode}&filter[status]=NONE`, adminCookie).expect(200);
    expect(none.body.total).toBe(0);
    const bad = await kit.get(`${URL}?year=${YEAR}&filter[code]=HV2345XY`, adminCookie).expect(200);
    expect(bad.body.total).toBe(0);
  });

  it('RESULTS_OPERATOR gets 403 on every route and without a session 401', async () => {
    const p = await world.player('R1');
    await kit.get(`${URL}?year=${YEAR}`, operatorCookie).expect(403);
    for (const [path, body] of [['paid', { playerId: p.id, year: YEAR }], ['waive', { playerId: p.id, year: YEAR, note: 'abc' }], ['undo', { playerId: p.id, year: YEAR }], ['bulk', { year: YEAR, action: 'PAID', playerIds: [p.id] }]] as const) {
      await post(path, body, operatorCookie).expect(403);
    }
    expect(await rowOf(p.id)).toBeNull();
    await kit.http.get(`${URL}?year=${YEAR}`).expect(401);
  });
});
