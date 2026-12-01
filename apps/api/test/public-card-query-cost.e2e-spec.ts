import type { Prisma } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_MATCH_CARD_SELECT } from '../src/modules/public-competition/public-match.serializer.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';

const RUNS = 30;
const CODES = ['MS', 'WS', 'MD', 'WD', 'XD'];

const withoutFormat = (node: { select: object }) => {
  const select: Record<string, unknown> = { ...node.select };
  delete select.matchFormat;
  return { select };
};

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

describe('cost of the three matchFormat sub-selects in the public match card (real Postgres)', () => {
  let kit: AuthTestKit;
  let fx: Fixtures;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, cookie, CODES);
    const players = new DrawFixtureKit(kit, cookie, fx);
    for (const code of CODES) {
      await players.addEntries(fx.subEvents[code]!, 0, 64);
      await kit.write('post', `${API}/sub-events/${fx.subEvents[code]}/draws`, cookie, { kind: 'MAIN' }).expect(201);
    }
  }, 600_000);

  afterAll(async () => {
    if (!kit) return;
    const matchIds = (await kit.prisma.match.findMany({ where: { eventId: fx?.eventId }, select: { id: true } })).map((m) => m.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: matchIds } } });
    await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
    await cleanupFixtures(kit, fx);
    await kit.close();
  }, 120_000);

  it('loads the same cards with and without the format sub-selects and logs both medians', async () => {
    const without = { ...PUBLIC_MATCH_CARD_SELECT, round: withoutFormat(PUBLIC_MATCH_CARD_SELECT.round), draw: withoutFormat(PUBLIC_MATCH_CARD_SELECT.draw), subEvent: withoutFormat(PUBLIC_MATCH_CARD_SELECT.subEvent) };
    const where = { eventId: fx.eventId, isVoided: false };
    const total = await kit.prisma.match.count({ where });
    expect(total).toBeGreaterThanOrEqual(300);

    const time = async (select: Prisma.MatchSelect) => {
      const started = performance.now();
      const rows = await kit.prisma.match.findMany({ where, orderBy: { matchNo: 'asc' }, select });
      expect(rows).toHaveLength(total);
      return performance.now() - started;
    };
    await time(PUBLIC_MATCH_CARD_SELECT);
    await time(without);
    const withTimes: number[] = [];
    const withoutTimes: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      // Interleave so cache warmth and machine noise hit both variants equally.
      withTimes.push(await time(PUBLIC_MATCH_CARD_SELECT));
      withoutTimes.push(await time(without));
    }
    const [withMedian, withoutMedian] = [median(withTimes), median(withoutTimes)];
    const ratio = withMedian / withoutMedian;
    console.log(`public-card-query-cost: ${total} matches, ${RUNS} runs, median with formats ${withMedian.toFixed(1)} ms, without ${withoutMedian.toFixed(1)} ms, ratio ${ratio.toFixed(2)}`);
    expect(ratio).toBeLessThan(2);
  }, 300_000);
});
