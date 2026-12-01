import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

describe('player-in-event console API (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let operatorCookie: string;
  let operatorId: string;
  let fx: Fixtures;
  let players: DrawFixtureKit;
  let ruleId: string;
  let mainDrawId: string;
  let partner: { id: string; fullName: string };
  let outsider: { id: string };

  const sub = (code: string) => fx.subEvents[code]!;
  const base = () => `${API}/events/${fx.eventId}/players`;
  const overview = (playerId: string, cookie = adminCookie) => kit.get(`${base()}/${playerId}`, cookie);
  const checkIn = (playerId: string, present: boolean, cookie = adminCookie) => kit.write('post', `${base()}/${playerId}/check-in`, cookie, { present });

  const msEntryOf = (index: number) =>
    kit.prisma.entry.findFirstOrThrow({ where: { subEventId: sub('MS'), competitor: { playerId: players.players[index]!.id } } });

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    const operator = await kit.createUser({ role: 'RESULTS_OPERATOR' });
    operatorId = operator.id;
    operatorCookie = await kit.signIn(operator);
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'MD', 'WD']);
    players = new DrawFixtureKit(kit, adminCookie, fx);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;

    // MS: 8 players, published knockout. WD: players 0-3 in a draft group draw. MD: players 6 + partner as a pair.
    await players.addEntries(sub('MS'), 0, 8);
    const created = await kit.write('post', `${API}/sub-events/${sub('MS')}/draws`, adminCookie, { kind: 'MAIN', seedCount: 0 }).expect(201);
    mainDrawId = created.body.data.id as string;
    await kit.write('post', `${API}/draws/${mainDrawId}/publish`, adminCookie, { expectedVersion: 0 }).expect(200);

    await kit.prisma.subEvent.update({ where: { id: sub('WD') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
    await players.addEntries(sub('WD'), 0, 4);
    await kit.write('post', `${API}/sub-events/${sub('WD')}/draws`, adminCookie, { kind: 'GROUP', groupCount: 1, advancePerGroup: 2 }).expect(201);

    partner = await createPlayer(kit, adminCookie, fx, { fullName: `Nam Đối Tác ${fx.tag}`, gender: 'MALE' });
    await kit.write('post', `${API}/sub-events/${sub('MD')}/entries`, adminCookie, { playerIds: [players.players[6]!.id, partner.id] }).expect(201);
    outsider = await createPlayer(kit, adminCookie, fx, { fullName: `Nam Ngoài Giải ${fx.tag}`, gender: 'MALE' });
  }, 180_000);

  afterAll(async () => {
    if (kit) {
      await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
      await cleanupFixtures(kit, fx);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
      await kit.close();
    }
  }, 60_000);

  it('search finds a singles player and a doubles partner, scoped to the event', async () => {
    const single = players.players[1]!;
    const hit = await kit.get(`${base()}?q=${encodeURIComponent(single.fullName)}`, adminCookie).expect(200);
    expect(hit.body.data).toEqual([expect.objectContaining({ id: single.id, name: single.fullName, checkedInAt: null })]);

    const pair = await kit.get(`${base()}?q=${encodeURIComponent(`đối tác ${fx.tag}`)}`, adminCookie).expect(200);
    expect(pair.body.data.map((row: { id: string }) => row.id)).toEqual([partner.id]);

    const none = await kit.get(`${base()}?q=${encodeURIComponent(`ngoài giải ${fx.tag}`)}`, adminCookie).expect(200);
    expect(none.body.data).toEqual([]);
    await kit.get(`${base()}?q=a`, adminCookie).expect(422);
  });

  it('overview lists both entries, the published bracket slot, the group slot and the open match', async () => {
    const player = players.players[0]!;
    const res = await overview(player.id).expect(200);
    const data = res.body.data;
    expect(data.player).toMatchObject({ id: player.id, name: player.fullName });
    expect(data.checkIn).toBeNull();
    expect(data.entries.map((e: { subEventCode: string }) => e.subEventCode).sort()).toEqual(['MS', 'WD']);
    const ms = data.entries.find((e: { subEventCode: string }) => e.subEventCode === 'MS');
    const wd = data.entries.find((e: { subEventCode: string }) => e.subEventCode === 'WD');
    expect(ms).toMatchObject({ status: 'CONFIRMED', inPublishedDraw: true });
    expect(wd).toMatchObject({ inPublishedDraw: false });

    const bracket = data.slots.find((s: { kind: string }) => s.kind === 'BRACKET');
    expect(bracket).toMatchObject({ drawId: mainDrawId, entryId: ms.id, drawStatus: 'PUBLISHED', drawVersion: expect.any(Number) });
    expect(bracket.positionId).toEqual(expect.any(String));
    const group = data.slots.find((s: { kind: string }) => s.kind === 'GROUP');
    expect(group).toMatchObject({ entryId: wd.id, drawStatus: 'DRAFT', groupCode: expect.any(String) });
    expect(group.groupId).toEqual(expect.any(String));

    const open = data.openMatches.find((m: { subEventCode: string }) => m.subEventCode === 'MS');
    expect(open).toMatchObject({ status: 'SCHEDULED', ready: true, version: 0, matchNo: expect.any(Number) });
    // The WD group draw is still a draft: its generated matches are not listed.
    expect(await kit.prisma.match.count({ where: { eventId: fx.eventId, subEventId: sub('WD') } })).toBeGreaterThan(0);
    expect(data.openMatches.map((m: { subEventCode: string }) => m.subEventCode)).toEqual(['MS']);
  });

  it('open matches leave out voided and BYE matches, like the results list', async () => {
    const entryId = (await msEntryOf(5)).id;
    const match = await kit.prisma.match.findFirstOrThrow({ where: { eventId: fx.eventId, OR: [{ side1EntryId: entryId }, { side2EntryId: entryId }] } });
    expect((await overview(players.players[5]!.id).expect(200)).body.data.openMatches).toHaveLength(1);
    await kit.prisma.match.update({ where: { id: match.id }, data: { isVoided: true } });
    expect((await overview(players.players[5]!.id).expect(200)).body.data.openMatches).toEqual([]);
    await kit.prisma.match.update({ where: { id: match.id }, data: { isVoided: false, resultType: 'BYE' } });
    expect((await overview(players.players[5]!.id).expect(200)).body.data.openMatches).toEqual([]);
  });

  it('a double "Có mặt" answers 200 both times and writes one audit row', async () => {
    const player = players.players[7]!;
    const [a, b] = await Promise.all([checkIn(player.id, true), checkIn(player.id, true)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const rows = await kit.prisma.auditLog.findMany({ where: { entityId: fx.eventId, action: 'event.checkIn' } });
    expect(rows.filter((r) => (r.after as { playerId?: string }).playerId === player.id)).toHaveLength(1);
    await checkIn(player.id, true).expect(200);
    expect((await kit.prisma.auditLog.findMany({ where: { entityId: fx.eventId, action: 'event.checkIn' } })).filter((r) => (r.after as { playerId?: string }).playerId === player.id)).toHaveLength(1);
  });

  it('overview of a doubles partner shows the pair entry; a player without entries is 404', async () => {
    const res = await overview(partner.id).expect(200);
    expect(res.body.data.entries).toEqual([expect.objectContaining({ subEventCode: 'MD', type: 'PAIR', players: expect.any(Array) })]);
    expect(res.body.data.entries[0].players).toHaveLength(2);
    const missing = await overview(outsider.id).expect(404);
    expect(missing.body.error.code).toBe('PLAYER_NOT_IN_EVENT');
    await checkIn(outsider.id, true).expect(404);
  });

  it('check-in sets the time and actor, writes an audit row, and present:false clears it', async () => {
    const player = players.players[2]!;
    const res = await checkIn(player.id, true).expect(200);
    expect(res.body.data.checkIn).toMatchObject({ at: expect.any(String) });
    const row = await kit.prisma.eventCheckIn.findUniqueOrThrow({ where: { eventId_playerId: { eventId: fx.eventId, playerId: player.id } } });
    expect(row.checkedInAt.toISOString()).toBe(res.body.data.checkIn.at);

    const again = await checkIn(player.id, true).expect(200);
    expect(again.body.data.checkIn.at).toBe(res.body.data.checkIn.at);
    const found = await kit.get(`${base()}?q=${encodeURIComponent(player.fullName)}`, adminCookie).expect(200);
    expect(found.body.data[0].checkedInAt).toBe(res.body.data.checkIn.at);

    const audits = await kit.prisma.auditLog.findMany({ where: { entityId: fx.eventId, action: 'event.checkIn' }, orderBy: { createdAt: 'asc' } });
    expect(audits.find((r) => (r.after as { playerId?: string }).playerId === player.id)).toMatchObject({ entity: 'Event', after: { present: true, playerId: player.id } });

    const cleared = await checkIn(player.id, false).expect(200);
    expect(cleared.body.data.checkIn).toBeNull();
    expect(await kit.prisma.eventCheckIn.count({ where: { eventId: fx.eventId, playerId: player.id } })).toBe(0);
    const last = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: fx.eventId, action: 'event.checkIn' }, orderBy: { createdAt: 'desc' } });
    expect(last.after).toMatchObject({ present: false });
    await kit.write('post', `${base()}/${player.id}/check-in`, adminCookie, { present: 'yes' }).expect(422);
  });

  it('a results operator may search, read and check in, with the operator recorded as actor', async () => {
    const player = players.players[3]!;
    await kit.get(`${base()}?q=${encodeURIComponent(player.fullName)}`, operatorCookie).expect(200);
    const res = await checkIn(player.id, true, operatorCookie).expect(200);
    expect(res.body.data.checkIn.byName).toEqual(expect.any(String));
    const row = await kit.prisma.eventCheckIn.findUniqueOrThrow({ where: { eventId_playerId: { eventId: fx.eventId, playerId: player.id } } });
    expect(row.checkedInById).toBe(operatorId);
  });

  it('a results operator still cannot withdraw from a draw (tournaments.update)', async () => {
    const ms = await msEntryOf(0);
    await kit.write('post', `${API}/draws/${mainDrawId}/withdraw-entry`, operatorCookie, { entryId: ms.id, reason: 'không đến', expectedVersion: 0 }).expect(403);
  });

  it('the publish-refusal message says "Đăng ký đang"', async () => {
    const ms = await msEntryOf(4);
    const res = await kit.write('patch', `${API}/entries/${ms.id}`, adminCookie, { status: 'WITHDRAWN' }).expect(409);
    expect(res.body.error.code).toBe('ENTRY_IN_PUBLISHED_DRAW');
    expect(res.body.error.message.startsWith('Đăng ký đang')).toBe(true);
  });
});
