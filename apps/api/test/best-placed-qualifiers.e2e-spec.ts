import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PublicGroupsQuery } from '../src/modules/public-competition/public-groups.query.js';
import { AuthTestKit, type TestUser } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder, type GroupInfo } from './support/best-placed-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { stepUp, straightWin, winWithOneGameLost } from './support/match-flow-helpers.js';

/** 15 entries in groups of 4, 4, 4 and 3; advance 2 plus the 2 best thirds, so the MAIN has 10 players in a 16 bracket. */
// These cases play whole groups and place the draw: under a loaded full-suite run the 5 s default is not enough (W7 gate).
const HEAVY_CASE_TIMEOUT_MS = 15_000;

describe('best-placed qualifiers: table, placement, freeze, reopen (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: TestUser;
  let cookie: string;
  let fx: Fixtures;
  let ruleId: string;
  let bp: BestPlacedKit;
  let groupDrawId: string;
  let mainId: string;
  let big: GroupInfo[];
  let small: GroupInfo;
  let slug: string;

  const sub = () => fx.subEvents.MS!;
  const adminTable = async () => (await kit.get(`${API}/draws/${groupDrawId}/groups`, cookie).expect(200)).body.data.bestPlaced;
  const publicTable = async () => (await kit.app.get(PublicGroupsQuery).groups(slug, 'MS'))!.bestPlaced!;
  const qualifiedThirds = async () => (await kit.prisma.groupStanding.findMany({ where: { group: { drawId: groupDrawId }, qualified: true, rank: 3 }, select: { entryId: true } })).map((r) => r.entryId).sort();
  const amend = async (id: string, body: object) => bp.api.post(`/matches/${id}/amend-scores`, { expectedVersion: (await kit.prisma.match.findUniqueOrThrow({ where: { id } })).version, reason: 'typo in game scores', ...body });
  const sideOf = (g: GroupInfo, m: { side1EntryId: string | null }, slot: number) => (g.slotOf.get(m.side1EntryId!) === slot ? 1 : 2) as 1 | 2;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.createUser({ role: 'ADMIN' });
    cookie = await kit.signIn(admin);
    fx = await createEventFixtures(kit, cookie, ['MS']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
    bp = new BestPlacedKit(kit, cookie, fx, new DrawFixtureKit(kit, cookie, fx), ruleId);
    const setup = await bp.setup('MS', { entries: 15, groupCount: 4, advance: 2, best: 2 });
    ({ groupDrawId, mainId } = setup);
    big = setup.groups.filter((g) => g.size === 4);
    small = setup.groups.find((g) => g.size === 3)!;
    expect(big).toHaveLength(3);
    const event = await kit.prisma.event.update({ where: { id: fx.eventId }, data: { publishStatus: 'PUBLISHED' } });
    slug = event.slug;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, [sub()].filter(Boolean), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 60_000);

  it('F: stays provisional while a group is unfinished; placing is refused in Vietnamese', async () => {
    // The thirds of the first two big groups win straight (ratio 2/4), the third group's third drops a game (2/5).
    await bp.playGroup(big[0]!, ladder(false));
    await bp.playGroup(big[1]!, ladder(false));
    await bp.playGroup(big[2]!, ladder(true));
    const admin1 = await adminTable();
    expect(admin1).toMatchObject({ place: 3, slots: 2, final: false });
    expect(admin1.rows.every((r: { qualified: boolean; byLot: boolean }) => !r.qualified && !r.byLot)).toBe(true);
    expect((await publicTable()).final).toBe(false);
    expect(await qualifiedThirds()).toEqual([]);

    const refused = await bp.place(mainId);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'BEST_PLACED_NOT_FINAL', message: 'Chưa xếp được hạng 3 tốt nhất: còn bảng chưa đấu xong.', pendingGroups: [small.code] });
  }, HEAVY_CASE_TIMEOUT_MS);

  it('F: the last group makes the table final; the two best thirds qualify in admin, public and GroupStanding', async () => {
    await bp.playGroup(small, ladder(false));
    const best = [big[0]!, big[1]!].map((g) => bp.entryAt(g, 3)).sort();
    expect(await qualifiedThirds()).toEqual(best);

    const table = await adminTable();
    expect(table.final).toBe(true);
    expect(table.rows.map((r: { entryId: string; qualified: boolean }) => [r.entryId, r.qualified]).filter(([, q]: [string, boolean]) => q).map(([id]: [string]) => id).sort()).toEqual(best);
    // Equal ratios are drawn by lot and marked; the third of the group of 3 has 2 matches and is ranked per match, last.
    expect(table.rows.map((r: { byLot: boolean }) => r.byLot)).toEqual([true, true, false, false]);
    expect(table.rows[3]).toMatchObject({ group: small.code, played: 2, qualified: false });
    expect(table.rows[2]).toMatchObject({ group: big[2]!.code, played: 3, qualified: false });

    const pub = await publicTable();
    expect(pub).toMatchObject({ place: 3, slots: 2, final: true });
    expect(pub.rows.map((r) => [r.group, r.qualified, r.byLot])).toEqual(table.rows.map((r: { group: string; qualified: boolean; byLot: boolean }) => [r.group, r.qualified, r.byLot]));
    expect(pub.rows[0]!.side.players.length).toBeGreaterThan(0);
  }, HEAVY_CASE_TIMEOUT_MS);

  it('F: placement seats the two thirds, no first-round match inside one group, and audits the draw', async () => {
    const res = await bp.place(mainId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const positions = await bp.positions(mainId);
    const seated = positions.filter((p) => (p.sourceRef as { type?: string } | null)?.type === 'BEST_PLACED' && p.entryId);
    expect(seated.map((p) => p.entryId).sort()).toEqual([big[0]!, big[1]!].map((g) => bp.entryAt(g, 3)).sort());

    const groupOf = new Map([...big, small].flatMap((g) => [...g.slotOf.keys()].map((id) => [id, g.code] as const)));
    const firstRound = await kit.prisma.match.findMany({ where: { drawId: mainId, round: { number: 1 }, side1EntryId: { not: null }, side2EntryId: { not: null } } });
    expect(firstRound.length).toBeGreaterThan(0);
    for (const m of firstRound) expect(groupOf.get(m.side1EntryId!), `match ${m.matchNo}`).not.toBe(groupOf.get(m.side2EntryId!));

    const after = (await bp.placementAudit(mainId)).after as { bestPlaced: { entryId: string; rank: number; byLot: boolean }[]; placementSeed: string; firstRoundClashes: number; exchanges: unknown[] };
    expect(after.bestPlaced.map((b) => b.rank)).toEqual([1, 2]);
    expect(after.placementSeed).toMatch(/^[0-9a-f]{32}$/);
    expect(after).toMatchObject({ firstRoundClashes: 0, exchanges: expect.any(Array) });
    expect(res.body.warnings).toBeUndefined();
  }, HEAVY_CASE_TIMEOUT_MS);

  it('F: every group of the draw is frozen; an amend that keeps the set passes, one that swaps it is refused', async () => {
    const tie = await kit.write('patch', `${API}/groups/${small.id}/manual-ranks`, cookie, { ranks: {}, reason: 'try anyway', expectedVersion: 0 });
    expect(tie.body.error.code).toBe('GROUPS_ALREADY_PLACED');
    const recompute = await bp.api.post(`/groups/${big[2]!.id}/recompute`);
    expect(recompute.body.error.code).toBe('GROUPS_ALREADY_PLACED');
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: groupDrawId } });
    const withdraw = await bp.api.post(`/draws/${groupDrawId}/withdraw-entry`, { entryId: bp.entryAt(small, 3), reason: 'withdrawn', expectedVersion: draw.version });
    expect(withdraw.body.error.code).toBe('GROUPS_ALREADY_PLACED');

    // Slot 1 of the first group beats slot 4 with a game lost: its ranks and the best thirds stay as they are.
    const keep = await bp.matchBetween(big[0]!, 1, 4);
    const format = (await bp.api.detail(keep.id)).format;
    expect((await amend(keep.id, { games: winWithOneGameLost(format, sideOf(big[0]!, keep, 1)) })).status).toBe(200);

    // The third of the third group wins one game against slot 1 (3 of 7 games becomes 4 of 7): it would overtake both seated thirds.
    const swap = await bp.matchBetween(big[2]!, 1, 3);
    const refused = await amend(swap.id, { games: winWithOneGameLost(format, sideOf(big[2]!, swap, 1)) });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: 'AMEND_CHANGES_PLACED_RANKS', message: 'Tỷ số mới làm đổi danh sách hạng 3 tốt nhất đã vào nhánh. Dùng "Mở lại" để sửa' });
    expect(straightWin(format, 1).length).toBeGreaterThan(0);
  }, HEAVY_CASE_TIMEOUT_MS);

  it('F: reopening a group match frees every best seat; confirming again and placing refills them', async () => {
    const m = await bp.matchBetween(big[0]!, 1, 2);
    const seatedBefore = (await bp.positions(mainId)).filter((p) => (p.sourceRef as { type?: string } | null)?.type === 'BEST_PLACED' && p.entryId).map((p) => p.entryId).sort();
    expect(seatedBefore).toHaveLength(2);
    await stepUp(kit, cookie, admin.password);
    const reopened = await bp.api.post(`/matches/${m.id}/reopen`, { expectedVersion: (await kit.prisma.match.findUniqueOrThrow({ where: { id: m.id } })).version, reason: 'wrong result entered' });
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200);

    const slots = (await bp.positions(mainId)).filter((p) => (p.sourceRef as { type?: string } | null)?.type === 'BEST_PLACED');
    expect(slots).toHaveLength(2);
    expect(slots.every((p) => p.source === 'BEST_PLACED' && p.entryId === null)).toBe(true);
    expect(slots.map((p) => p.sourceRef)).toEqual([expect.objectContaining({ type: 'BEST_PLACED', place: 3 }), expect.objectContaining({ type: 'BEST_PLACED', place: 3 })]);
    expect(await qualifiedThirds()).toEqual([]);
    expect((await bp.place(mainId)).status).toBe(409);

    expect((await bp.api.win(m.id, sideOf(big[0]!, m, 1))).status).toBe(200);
    expect(await qualifiedThirds()).toEqual(seatedBefore);
    expect((await bp.place(mainId)).status).toBe(200);
    const seatedAfter = (await bp.positions(mainId)).filter((p) => (p.sourceRef as { type?: string } | null)?.type === 'BEST_PLACED' && p.entryId).map((p) => p.entryId).sort();
    expect(seatedAfter).toEqual(seatedBefore);
  }, HEAVY_CASE_TIMEOUT_MS);
});
