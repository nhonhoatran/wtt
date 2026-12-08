import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupDraws } from './support/draw-play-helpers.js';
import { DrawFixtureKit } from './support/draw-fixtures.js';
import { API, cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { createScoringRule } from './support/group-test-helpers.js';

const KEY = 'draw.revealScreen.enabled';
const THEME_KEY = 'draw.revealScreen.theme';
const LOGO_KEY = 'draw.revealScreen.showLogo';

describe('draw reveal screen switch on the draw views (real Postgres)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let readOnlyCookie: string;
  let fx: Fixtures;
  let ruleId: string;
  let groupDrawId: string;
  let mainDrawId: string;

  const sub = (code: string) => fx.subEvents[code]!;
  const view = (kind: 'groups' | 'bracket', drawId: string, cookie = adminCookie) => kit.get(`${API}/draws/${drawId}/${kind}`, cookie).expect(200);
  const setSwitch = (value: boolean) => kit.write('put', `${API}/settings/${KEY}`, adminCookie, { value }).expect(200);
  const keysOf = (body: { data: Record<string, unknown> }) => Object.keys(body.data).filter((key) => key !== 'revealScreen' && key !== 'revealOptions').sort();

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    readOnlyCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'WS']);
    ruleId = (await createScoringRule(kit, fx.tag, null)).id;
    await kit.prisma.subEvent.update({ where: { id: sub('MS') }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: ruleId } });
    const players = new DrawFixtureKit(kit, adminCookie, fx);
    await players.addEntries(sub('MS'), 0, 8, { seeds: 2 });
    await players.addEntries(sub('WS'), 8, 6, { seeds: 2 });
    groupDrawId = (await kit.write('post', `${API}/sub-events/${sub('MS')}/draws`, adminCookie, { kind: 'GROUP', groupCount: 2, advancePerGroup: 2 }).expect(201)).body.data.id;
    mainDrawId = (await kit.write('post', `${API}/sub-events/${sub('WS')}/draws`, adminCookie, { kind: 'MAIN' }).expect(201)).body.data.id;
    await kit.prisma.appSetting.deleteMany({ where: { key: { in: [KEY, THEME_KEY, LOGO_KEY] } } });
  }, 240_000);

  afterAll(async () => {
    if (kit) {
      await kit.prisma.appSetting.deleteMany({ where: { key: { in: [KEY, THEME_KEY, LOGO_KEY] } } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: KEY } });
      await cleanupDraws(kit, Object.values(fx?.subEvents ?? {}), fx?.eventId);
      await cleanupFixtures(kit, fx);
      await kit.prisma.groupScoringRule.deleteMany({ where: { id: ruleId } });
      await kit.close();
    }
  }, 60_000);

  it('is off by default on both views, for an admin and for a read-only role', async () => {
    for (const cookie of [adminCookie, readOnlyCookie]) {
      expect((await view('groups', groupDrawId, cookie)).body.data.revealScreen).toBe(false);
      expect((await view('bracket', mainDrawId, cookie)).body.data.revealScreen).toBe(false);
    }
  });

  it('turns on through the settings endpoint, is audited, and changes no other field', async () => {
    const before = { groups: keysOf((await view('groups', groupDrawId)).body), bracket: keysOf((await view('bracket', mainDrawId)).body) };
    await setSwitch(true);
    const groups = await view('groups', groupDrawId);
    const bracket = await view('bracket', mainDrawId);
    expect(groups.body.data.revealScreen).toBe(true);
    expect(bracket.body.data.revealScreen).toBe(true);
    expect(keysOf(groups.body)).toEqual(before.groups);
    expect(keysOf(bracket.body)).toEqual(before.bracket);
    const audit = await kit.prisma.auditLog.findMany({ where: { entityId: KEY, action: 'setting.update' } });
    expect(audit.length).toBeGreaterThan(0);
    await setSwitch(false);
    expect((await view('groups', groupDrawId)).body.data.revealScreen).toBe(false);
  });

  it('keeps the random seed hidden from a read-only role whatever the switch says', async () => {
    await setSwitch(true);
    expect((await view('bracket', mainDrawId)).body.data.randomSeed).toBeTruthy();
    const hidden = await view('bracket', mainDrawId, readOnlyCookie);
    expect(hidden.body.data.randomSeed).toBeUndefined();
    expect((await view('groups', groupDrawId, readOnlyCookie)).body.data.randomSeed).toBeUndefined();
  });

  it('sends the stage options with both views: light theme and logo shown by default, then the saved values', async () => {
    const defaults = (await view('groups', groupDrawId)).body.data.revealOptions;
    expect(defaults).toMatchObject({ theme: 'light', showLogo: true, logo: null, logoStyle: expect.stringMatching(/^(WORDMARK|TEXT)$/) });
    await kit.write('put', `${API}/settings/${THEME_KEY}`, adminCookie, { value: 'dark' }).expect(200);
    await kit.write('put', `${API}/settings/${LOGO_KEY}`, adminCookie, { value: false }).expect(200);
    for (const body of [(await view('groups', groupDrawId)).body, (await view('bracket', mainDrawId, readOnlyCookie)).body]) {
      expect(body.data.revealOptions).toMatchObject({ theme: 'dark', showLogo: false, logo: null });
    }
    await kit.write('put', `${API}/settings/${THEME_KEY}`, adminCookie, { value: 'purple' }).expect(422);
  });
});
