import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lockSubEvent } from '@kamito/db';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';

const API = '/api/v1/admin';

describe('sub-event edit racing the first draw (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let fx: Fixtures;
  let subId: string;
  let otherFormatId: string;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fx = await createEventFixtures(kit, admin, ['MS']);
    subId = fx.subEvents.MS!;
    otherFormatId = (
      await kit.write('post', `${API}/match-formats`, admin, { name: `Race ${fx.tag}`, bestOf: 3, pointsPerGame: 11, winBy: 2, estimatedMinutes: 20 }).expect(201)
    ).body.data.id;
  });

  afterAll(async () => {
    if (kit) {
      await kit.prisma.draw.deleteMany({ where: { subEventId: subId } });
      await cleanupFixtures(kit, fx);
      await kit.prisma.matchFormat.deleteMany({ where: { id: otherFormatId } });
      await kit.close();
    }
  });

  it('a rule edit waits for an in-flight draw and then refuses, leaving the row unchanged', async () => {
    const before = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: subId } });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    // Stands in for draw generation: it takes the sub-event lock first and creates the draw, but has not committed yet.
    const generating = kit.prisma.$transaction(async (tx) => {
      await lockSubEvent(tx, subId);
      await tx.draw.create({ data: { subEventId: subId, kind: 'MAIN', randomSeed: `race-${fx.tag}`, size: 4 } });
      locked();
      await gate;
    });
    await holding;

    let settled = false;
    const edit = kit
      .write('patch', `${API}/events/${fx.eventId}/sub-events/${subId}`, admin, { matchFormatId: otherFormatId })
      .then((res) => ((settled = true), res));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(settled).toBe(false);
    release();
    await generating;

    const res = await edit;
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SUB_EVENT_HAS_DRAFT_DRAW');
    expect((await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: subId } })).matchFormatId).toBe(before.matchFormatId);
  });
});
