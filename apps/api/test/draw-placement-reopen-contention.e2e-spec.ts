import { loadMatchLockedAcrossDraws } from '../src/modules/match-results/match-lock.js';
import { loadDrawLocked } from '../src/modules/draws/draw-lock.js';
import { lockGroups } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { BestPlacedKit, ladder, type GroupInfo } from './support/best-placed-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';
import { stepUp, winWithOneGameLost } from './support/match-flow-helpers.js';

type Tx = Parameters<typeof loadDrawLocked>[0];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Placement (SubEvent, MAIN draw, GROUP rows) and group-match reopen (SubEvent, GROUP draw + rows, MAIN draw) take their locks in
 * different draw orders. Both open with the SubEvent lock, so one waits for the other before holding anything: no cycle. These tests
 * run the real lock helpers of both writers in two overlapping transactions, bounded by lock_timeout.
 */
describe('placement vs group-match reopen: lock order and withdrawal scenarios (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let password: string;
  let fx: Fixtures;
  let ruleId: string;
  let bp: BestPlacedKit;
  let mainId: string;
  let groupDrawId: string;
  let groups: GroupInfo[];
  let matchId: string;

  const interactive = <T>(fn: (tx: Tx) => Promise<T>) => kit.prisma.$transaction(fn as never, { timeout: 20_000, maxWait: 10_000 }) as Promise<T>;
  const placementLocks = async (tx: Tx) => {
    await loadDrawLocked(tx, mainId);
    await lockGroups(tx, groupDrawId);
  };
  const reopenLocks = async (tx: Tx) => {
    await loadMatchLockedAcrossDraws(tx, matchId);
  };
  const boundedBy = (ms: number) => async (tx: Tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${ms}ms'`);
  };

  /** Runs `holder` to completion of its locks, keeps them while `during` runs, then commits. */
  async function overlap(holder: (tx: Tx) => Promise<void>, waiter: (tx: Tx) => Promise<void>, waitMs: number) {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let acquired!: () => void;
    const holding = new Promise<void>((resolve) => (acquired = resolve));
    const first = interactive(async (tx) => {
      await holder(tx);
      acquired();
      await held;
    });
    await holding;
    const probe = await kit.prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Draw" WHERE "id" = ${groupDrawId} FOR UPDATE NOWAIT`.then(
      (rows) => ({ rows }),
      (error: unknown) => ({ error }),
    );
    const second = interactive(async (tx) => {
      await boundedBy(waitMs)(tx);
      await waiter(tx);
    }).then(
      () => 'done' as const,
      (error: { code?: string; message?: string; meta?: { code?: string } }) => `${error.code}/${error.meta?.code ?? ''}/${String(error.message).slice(0, 80)}`,
    );
    const outcome = await second;
    release();
    await first;
    return { outcome, probe };
  }

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const admin = await kit.createUser({ role: 'ADMIN' });
    password = admin.password;
    cookie = await kit.signIn(admin);
    fx = await createEventFixtures(kit, cookie, ['MS']);
    ruleId = (await createScoringRule(kit, fx.tag, 'KEEP_PLAYED_RESULTS')).id;
    bp = new BestPlacedKit(kit, cookie, fx, new DrawFixtureKit(kit, cookie, fx), ruleId);
    const setup = await bp.setup('MS', { entries: 12, groupCount: 3, advance: 2, best: 1 });
    ({ mainId, groupDrawId, groups } = setup);
    for (const g of groups) await bp.playGroup(g, ladder(true));
    matchId = (await bp.matchBetween(groups[1]!, 1, 3)).id;
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    if (ruleId) await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
    await kit.close();
  }, 60_000);

  it('placement holds its locks: reopen times out at the SubEvent lock holding nothing (no deadlock), then succeeds once placement commits', async () => {
    const blocked = await overlap(placementLocks, reopenLocks, 700);
    expect(blocked.outcome).toMatch(/55P03|lock timeout/);
    // The GROUP draw row is free for a third session: the reopen never got past the SubEvent lock.
    expect('rows' in blocked.probe).toBe(true);
    const waited = await overlap(placementLocks, async () => undefined, 700);
    expect(waited.outcome).toBe('done');
    const t0 = Date.now();
    const both = await Promise.all([
      interactive(async (tx) => { await boundedBy(8000)(tx); await placementLocks(tx); await sleep(500); }),
      sleep(100).then(() => interactive(async (tx) => { await boundedBy(8000)(tx); await reopenLocks(tx); })),
    ]);
    expect(both).toHaveLength(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(450);
  }, 60_000);

  it('reopen holds its locks: placement times out at the SubEvent lock holding nothing, then succeeds once reopen commits', async () => {
    const blocked = await overlap(reopenLocks, placementLocks, 700);
    expect(blocked.outcome).toMatch(/55P03|lock timeout/);
    expect('rows' in blocked.probe).toBe(false);
    const t0 = Date.now();
    const both = await Promise.all([
      interactive(async (tx) => { await boundedBy(8000)(tx); await reopenLocks(tx); await sleep(500); }),
      sleep(100).then(() => interactive(async (tx) => { await boundedBy(8000)(tx); await placementLocks(tx); })),
    ]);
    expect(both).toHaveLength(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(450);
  }, 60_000);

  it('real endpoints racing: place-group-qualifiers and a group-match reopen never 5xx and leave a consistent bracket', async () => {
    await stepUp(kit, cookie, password);
    const match = await kit.prisma.match.findUniqueOrThrow({ where: { id: matchId } });
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: mainId } });
    const [placed, reopened] = await Promise.all([
      bp.api.post(`/draws/${mainId}/place-group-qualifiers`, { expectedVersion: draw.version }),
      bp.api.post(`/matches/${matchId}/reopen`, { expectedVersion: match.version, reason: 'wrong result entered' }),
    ]);
    expect([placed.status, reopened.status].every((s) => s < 500), JSON.stringify([placed.body, reopened.body])).toBe(true);
    expect([200, 409]).toContain(placed.status);
    expect(reopened.status).toBe(200);
    const row = await kit.prisma.match.findUniqueOrThrow({ where: { id: matchId } });
    expect(row.status).toBe('LIVE');
    // Whichever won the SubEvent lock, no MAIN seat may hold an entry of an unfinished group.
    const seats = await bp.positions(mainId);
    const seated = seats.filter((p) => p.source === 'GROUP_PLACE' && p.entryId);
    const unfinished = new Set(groups[1]!.slotOf.keys());
    if (placed.status === 200) expect(seated.filter((p) => unfinished.has(p.entryId!)).length).toBe(0);
    else expect(placed.body.error.code).toMatch(/GROUPS_NOT_FINISHED|BEST_PLACED_NOT_FINAL/);
    // Replay + place again always lands.
    expect((await bp.api.win(matchId, groups[1]!.slotOf.get(row.side1EntryId!) === 1 ? 1 : 2)).status).toBe(200);
    expect((await bp.place(mainId)).status).toBe(200);
  }, 120_000);

  it('withdrawn group winner: score-only amend works, winner-changing amend is refused, reopen + replay + refill never reseats the withdrawn entry', async () => {
    await stepUp(kit, cookie, password);
    const group = groups[0]!;
    const winner = bp.entryAt(group, 1);
    const draw = await kit.prisma.draw.findUniqueOrThrow({ where: { id: mainId } });
    const withdrawn = await bp.api.post(`/draws/${mainId}/withdraw-entry`, { entryId: winner, reason: 'withdrawn', expectedVersion: draw.version });
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(200);

    const m = await bp.matchBetween(group, 1, 2);
    const format = (await bp.api.detail(m.id)).format;
    const side = group.slotOf.get(m.side1EntryId!) === 1 ? 1 : 2;
    const same = await bp.api.post(`/matches/${m.id}/amend-scores`, { expectedVersion: m.version, reason: 'typo in scores', games: winWithOneGameLost(format, side) });
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    const fresh = await kit.prisma.match.findUniqueOrThrow({ where: { id: m.id } });
    const flipped = await bp.api.post(`/matches/${m.id}/amend-scores`, { expectedVersion: fresh.version, reason: 'winner was wrong', games: winWithOneGameLost(format, side === 1 ? 2 : 1) });
    expect(flipped.status).toBe(400);
    expect(flipped.body.error.code).toBe('MATCH_WINNER_CHANGED');

    const other = await bp.matchBetween(group, 1, 3);
    const reopened = await bp.api.post(`/matches/${other.id}/reopen`, { expectedVersion: other.version, reason: 'wrong result entered' });
    expect(reopened.status, JSON.stringify(reopened.body)).toBe(200);
    // Refill is refused while the group is unfinished, and the refusal keeps its machine details.
    const early = await bp.place(mainId);
    expect(early.status).toBe(409);
    expect(early.body.error).toMatchObject({ code: 'BEST_PLACED_NOT_FINAL', pendingGroups: [group.code] });
    const side13 = group.slotOf.get(other.side1EntryId!) === 1 ? 1 : 2;
    expect((await bp.api.win(other.id, side13)).status).toBe(200);
    expect((await bp.place(mainId)).status).toBe(200);

    const seats = await bp.positions(mainId);
    expect(seats.filter((p) => p.entryId === winner)).toEqual([]);
    const own = seats.filter((p) => (p.sourceRef as { group?: string } | null)?.group === group.code);
    expect(own.length).toBeGreaterThan(0);
    expect((await kit.prisma.entry.findUniqueOrThrow({ where: { id: winner } })).status).toBe('WITHDRAWN');
  }, 180_000);
});
