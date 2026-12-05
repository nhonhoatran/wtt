import type { Match } from '@kamito/db';
import { publicSiteDisplaySettings, tournamentSettings } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { publicGet } from './support/public-api-kit.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, type TeamWorld } from './support/team-fixtures.js';
import { publicTeamWorld, publishTeamDraw, type TeamRow } from './support/public-team-world.js';

const ACCENT = tournamentSettings.teamNamesIgnoreAccents.key;
const ROSTER = publicSiteDisplaySettings.entriesShowTeamRoster.key;
const PAGE_SIZE = tournamentSettings.publicListPageSize.key;
// The first four play the published knockout; the last two are entered afterwards (listed, not drawn).
const DRAWN = ['Hà Nội', 'Đà Nẵng', 'An Giang', 'Zeta'];
const EXTRA = ['Bình Định', 'đội hà nội 2'];
const RAW_ORDER = ['An Giang', 'Bình Định', 'Hà Nội', 'Zeta', 'Đà Nẵng', 'đội hà nội 2'];
const ACCENT_ORDER = ['An Giang', 'Bình Định', 'Đà Nẵng', 'đội hà nội 2', 'Hà Nội', 'Zeta'];

describe('accent-insensitive team order, search and the entries roster line (real Postgres)', () => {
  let kit: AuthTestKit;
  let secret: string;
  let cookie: string;
  const worlds: TeamWorld[] = [];
  let slug: string;
  let code: string;
  let tag: string;
  let eventId: string;
  let subEventId: string;
  let teams: Map<string, TeamRow>;
  let ties: Match[];

  const put = (key: string, value: boolean | number) => kit.write('put', `${API}/settings/${key}`, cookie, { value }).expect(200);
  const data = async (path: string) => (await publicGet(kit, secret, `events/${slug}/${path}`).expect(200)).body.data;
  const full = (name: string) => `${name} ${tag}`;
  const baseName = (name: string) => name.replace(` ${tag}`, '');
  const order = async () => (await data(`entries/${code}`)).items.map((item: { team: { name: string } }) => baseName(item.team.name));
  const tiesOf = (...names: string[]) => {
    const entryIds = names.map((name) => teams.get(name)!.entryId);
    return ties.filter((m) => entryIds.includes(m.side1EntryId!) || entryIds.includes(m.side2EntryId!)).map((m) => m.matchNo).sort((a, b) => a - b);
  };
  const publicSearch = async (q: string) => ((await data(`matches?state=upcoming&q=${encodeURIComponent(q)}`)).items as { matchNo: number }[]).map((m) => m.matchNo).sort((a, b) => a - b);
  const adminEntries = async (q: string) => {
    const res = await kit.get(`${API}/sub-events/${subEventId}/entries?q=${encodeURIComponent(q)}&pageSize=50`, cookie).expect(200);
    return (res.body.data as { id: string }[]).map((row) => row.id).sort();
  };
  const adminResults = async (q: string) => {
    const res = await kit.get(`${API}/events/${eventId}/matches?q=${encodeURIComponent(q)}&pageSize=50`, cookie).expect(200);
    return (res.body.data as { matchNo: number }[]).map((row) => row.matchNo).sort((a, b) => a - b);
  };
  const entryIdsOf = (...names: string[]) => names.map((name) => teams.get(name)!.entryId).sort();

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    const made = await publicTeamWorld(kit, worlds, {}, DRAWN.length, (i, t) => `${DRAWN[i]} ${t}`);
    ({ slug, code } = made);
    tag = made.w.tag;
    eventId = made.w.eventId;
    subEventId = made.w.subEventId;
    teams = new Map(made.teams.map((team) => [baseName(team.name), team]));
    const drawId = await publishTeamDraw(kit, cookie, subEventId, 'MAIN');
    ties = (await kit.prisma.match.findMany({ where: { drawId } })).filter((m) => m.side1EntryId && m.side2EntryId);
    expect(ties).toHaveLength(2);
    for (const name of EXTRA) {
      const playerIds = await createTeamPlayers(kit, made.w, 3);
      const entry = await createTeamEntry(kit.prisma, subEventId, full(name), playerIds);
      teams.set(name, { ...entry, slug: '', name: full(name), playerIds });
    }
    await kit.prisma.team.update({ where: { id: teams.get('Hà Nội')!.teamId }, data: { nameEn: `Hà Nội City ${tag}` } });
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await kit.prisma.appSetting.deleteMany({ where: { key: { in: [ACCENT, ROSTER, PAGE_SIZE] } } });
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [ACCENT, ROSTER, PAGE_SIZE] } } });
    await cleanupTeamWorlds(kit, worlds);
    await kit.close();
  }, 120_000);

  it('switch off: order, searches and payload are exactly today\'s', async () => {
    expect(await order()).toEqual(RAW_ORDER);
    expect(await publicSearch('ha noi')).toEqual([]);
    expect(await publicSearch('noi city')).toEqual([]);
    expect(await adminEntries('ha noi')).toEqual([]);
    expect(await adminResults('ha noi')).toEqual([]);
    expect(await publicSearch('HÀ NỘI')).toEqual(tiesOf('Hà Nội'));
    expect(await adminEntries('hà nội')).toEqual(entryIdsOf('Hà Nội', 'đội hà nội 2'));
    const list = await data(`entries/${code}`);
    expect(list.total).toBe(6);
    for (const item of list.items) expect(Object.keys(item)).not.toContain('roster');
  });

  it('accent switch on: Vietnamese order and search in public, admin entries and admin results', async () => {
    await put(ACCENT, true);
    expect(await order()).toEqual(ACCENT_ORDER);
    const list = await data(`entries/${code}`);
    expect(list.total).toBe(6);
    const hanoi = tiesOf('Hà Nội');
    expect(hanoi.length).toBeGreaterThan(0);
    for (const q of ['ha noi', 'HÀ NỘI', 'noi city']) {
      expect(await publicSearch(q), q).toEqual(hanoi);
      expect(await adminResults(q), q).toEqual(hanoi);
    }
    expect(await adminEntries('ha noi')).toEqual(entryIdsOf('Hà Nội', 'đội hà nội 2'));
    expect(await adminEntries('noi city')).toEqual(entryIdsOf('Hà Nội'));
    expect(await publicSearch('da nang')).toEqual(tiesOf('Đà Nẵng'));
    expect(await adminResults('DA NANG')).toEqual(tiesOf('Đà Nẵng'));
    expect(await adminEntries('dong')).toEqual([]);
    expect(await adminEntries('đà nẵng')).toEqual(entryIdsOf('Đà Nẵng'));
    expect(await publicSearch('nguyen khong co')).toEqual([]);
  });

  it('admin results: a match number, #N and a bare "d" behave with the switch on', async () => {
    await put(ACCENT, true);
    const [first] = ties;
    expect(await adminResults(String(first!.matchNo))).toEqual([first!.matchNo]);
    expect(await adminResults(`#${first!.matchNo}`)).toEqual([first!.matchNo]);
    // "d" is a letter, not a number: it must search team names ("Đà Nẵng" starts with đ).
    const withD = await adminResults('d');
    for (const no of tiesOf('Đà Nẵng')) expect(withD).toContain(no);
    // No accent-free team name holds "dd" unless the random tag does.
    expect(await adminResults('dd')).toEqual(tag.includes('dd') ? tiesOf(...teams.keys()) : []);
  });

  it('a member\'s name still finds nothing by team, switch on', async () => {
    const member = await kit.prisma.player.findUniqueOrThrow({ where: { id: teams.get('Hà Nội')!.playerIds[0]! } });
    expect(await publicSearch(member.fullName)).toEqual([]);
  });

  it('roster switch alone adds roster to team items in member order with public names, accent order unaffected', async () => {
    await put(ACCENT, false);
    await put(ROSTER, true);
    const team = teams.get('Hà Nội')!;
    await kit.prisma.player.update({ where: { id: team.playerIds[1]! }, data: { publicDisplayName: `Bí Danh ${tag}` } });
    const members = await kit.prisma.teamMember.findMany({ where: { teamId: team.teamId }, orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }], include: { player: true } });
    const list = await data(`entries/${code}`);
    expect(list.items.map((i: { team: { name: string } }) => baseName(i.team.name))).toEqual(RAW_ORDER);
    const item = list.items.find((i: { team: { name: string } }) => baseName(i.team.name) === 'Hà Nội');
    expect(item.roster).toHaveLength(3);
    expect(item.roster.map((p: { name: string }) => p.name)).toEqual(members.map((m) => m.player.publicDisplayName ?? m.player.fullName));
    expect(JSON.stringify(item.roster)).toContain(`Bí Danh ${tag}`);
    const hidden = members.find((m) => m.playerId === team.playerIds[1])!.player.fullName;
    expect(JSON.stringify(item.roster)).not.toContain(hidden);
    for (const other of list.items) expect(other.roster).toHaveLength(3);
  });

  it('roster key is gone again once its switch is off', async () => {
    await put(ROSTER, false);
    const list = await data(`entries/${code}`);
    for (const item of list.items) expect(Object.keys(item)).not.toContain('roster');
  });

  it('accent order holds across a page boundary and a team with no members has an empty roster', async () => {
    const world = worlds[0]!;
    const withMembers = await createTeamEntry(kit.prisma, subEventId, full('Ánh Dương'), await createTeamPlayers(kit, world, 3));
    await createTeamEntry(kit.prisma, subEventId, full('Zulu'), []);
    await put(PAGE_SIZE, 6);
    await put(ACCENT, true);
    await put(ROSTER, true);
    const names = (list: { items: { team: { name: string } }[] }) => list.items.map((i) => baseName(i.team.name));
    const one = await data(`entries/${code}`);
    const two = await data(`entries/${code}?page=2`);
    expect(one.total).toBe(8);
    expect([...names(one), ...names(two)]).toEqual(['An Giang', 'Ánh Dương', 'Bình Định', 'Đà Nẵng', 'đội hà nội 2', 'Hà Nội', 'Zeta', 'Zulu']);
    expect(names(two)).toEqual(['Zeta', 'Zulu']);
    expect(two.items[1].roster).toEqual([]);
    expect(one.items[1].roster).toHaveLength(3);
    expect(withMembers.entryId).toBeTruthy();
  });
});
