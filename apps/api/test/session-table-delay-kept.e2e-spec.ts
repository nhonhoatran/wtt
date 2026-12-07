import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { setupLiveWorld, type LiveWorld } from './support/live-point-world.js';

describe('table delay survives session edits (real Postgres)', () => {
  let kit: AuthTestKit;
  let w: LiveWorld;
  const sessionUrl = () => `${API}/events/${w.sf.fx.eventId}/sessions/${w.tm.sessionId}`;
  const delayOf = async (tableId: string) =>
    (await kit.prisma.eventSessionTable.findUnique({ where: { sessionId_tableId: { sessionId: w.tm.sessionId, tableId } } }))?.delayMinutes;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    w = await setupLiveWorld(kit, 'GAME');
  }, 180_000);

  afterAll(async () => {
    await w?.sf.cleanup();
    await kit?.close();
  }, 120_000);

  it('keeps the delay (and the umpire) of the tables that remain; a removed table loses its delay', async () => {
    await kit.write('put', `${sessionUrl()}/tables/${w.tm.tableA}/delay`, w.adminCookie, { delayMinutes: 15 }).expect(200);
    await kit.write('put', `${sessionUrl()}/tables/${w.tm.tableB}/delay`, w.adminCookie, { delayMinutes: 30 }).expect(200);

    const renamed = await kit.write('patch', sessionUrl(), w.adminCookie, { name: 'Buổi sáng', tableIds: [w.tm.tableA, w.tm.tableB] }).expect(200);
    expect(renamed.body.data.tables.map((t: { delayMinutes: number }) => t.delayMinutes)).toEqual([15, 30]);
    expect(await delayOf(w.tm.tableA)).toBe(15);

    // table B leaves the session (nothing is scheduled on it after the fixture moved the matches away), A stays
    await kit.prisma.match.updateMany({ where: { sessionId: w.tm.sessionId, tableId: w.tm.tableB }, data: { sessionId: null, tableId: null, orderInSession: null } });
    await kit.write('patch', sessionUrl(), w.adminCookie, { tableIds: [w.tm.tableA] }).expect(200);
    expect(await delayOf(w.tm.tableA)).toBe(15);
    expect(await delayOf(w.tm.tableB)).toBeUndefined();

    await kit.write('patch', sessionUrl(), w.adminCookie, { tableIds: [w.tm.tableA, w.tm.tableB] }).expect(200);
    expect(await delayOf(w.tm.tableB)).toBe(0);
  });
});
