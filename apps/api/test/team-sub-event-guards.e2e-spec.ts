import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API } from './support/entries-fixtures.js';
import { openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit } from './support/public-account-kit.js';
import { cleanupTeamWorlds, createTeamEntry, createTeamPlayers, teamSubEvent, type TeamWorld } from './support/team-fixtures.js';

/** The worker is not an api dependency; its row mapper loads by file URL like the import processors. */
type MapEntryRow = (raw: Record<string, string>, subEvents: Map<string, object>, year: number) => { errors: string[] };

describe('team sub-event guards (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let admin: string;
  let world: TeamWorld;
  let groupWorld: TeamWorld;
  const extraDisciplineIds: string[] = [];
  const subEventsUrl = () => `${API}/events/${world.eventId}/sub-events`;
  const teamDiscipline = async () => {
    const tag = randomUUID().slice(0, 6);
    const row = await kit.prisma.discipline.create({ data: { code: `TG-${tag}`, name: `Đồng đội ${tag}`, competitorKind: 'TEAM', genderRule: 'OPEN' } });
    extraDisciplineIds.push(row.id);
    return row.id;
  };
  const write = (method: 'post' | 'patch', url: string, body: object) => kit.admin.write(method, url, admin, body);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    world = await teamSubEvent(kit.admin, 'FIVE_SINGLES');
    groupWorld = await teamSubEvent(kit.admin, 'FIVE_SINGLES', { format: 'GROUP_KNOCKOUT' });
    for (let i = 0; i < 6; i += 1) await createTeamEntry(kit.prisma, groupWorld.subEventId, `Bảng ${groupWorld.tag} ${i}`, []);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await cleanupTeamWorlds(kit.admin, [world, groupWorld].filter(Boolean));
      await kit.prisma.discipline.deleteMany({ where: { id: { in: extraDisciplineIds } } });
    } finally {
      await kit.close();
    }
  }, 120_000);

  it('a TEAM sub-event needs a valid tie format', async () => {
    const disciplineId = await teamDiscipline();
    const base = { disciplineId, format: 'KNOCKOUT' };
    const missing = await write('post', subEventsUrl(), base).expect(422);
    expect(missing.body.error).toMatchObject({ code: 'TEAM_FORMAT_REQUIRED', fields: { teamFormat: expect.any(String) } });
    expect((await write('post', subEventsUrl(), { ...base, teamFormat: 'SIX_SINGLES' }).expect(422)).body.error.fields).toHaveProperty('teamFormat');
    const bulk = await write('post', `${subEventsUrl()}/bulk`, { items: [{ disciplineId }], defaults: { format: 'KNOCKOUT' } }).expect(422);
    expect(bulk.body.error).toMatchObject({ code: 'TEAM_FORMAT_REQUIRED', fields: { 'defaults.teamFormat': expect.any(String) } });
    const created = await write('post', subEventsUrl(), { ...base, teamFormat: 'SINGLES_DOUBLES_SINGLES', hasThirdPlaceMatch: true }).expect(201);
    expect(created.body.data).toMatchObject({ teamFormat: 'SINGLES_DOUBLES_SINGLES', hasThirdPlaceMatch: true });
  });

  it('singles take no tie format; TEAM takes no ranking list and no qualifying', async () => {
    const ms = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const singles = await write('post', subEventsUrl(), { disciplineId: ms.id, format: 'KNOCKOUT', teamFormat: 'FIVE_SINGLES' }).expect(422);
    expect(singles.body.error.code).toBe('TEAM_FORMAT_NOT_ALLOWED');
    const team = { disciplineId: await teamDiscipline(), format: 'KNOCKOUT', teamFormat: 'FIVE_SINGLES' };
    expect((await write('post', subEventsUrl(), { ...team, rankingListId: randomUUID() }).expect(422)).body.error.code).toBe('TEAM_RANKING_NOT_SUPPORTED');
    expect((await write('post', subEventsUrl(), { ...team, hasQualifying: true }).expect(422)).body.error.code).toBe('TEAM_QUALIFYING_NOT_SUPPORTED');
    const patched = await write('patch', `${subEventsUrl()}/${world.subEventId}`, { hasQualifying: true }).expect(422);
    expect(patched.body.error.code).toBe('TEAM_QUALIFYING_NOT_SUPPORTED');
    expect((await write('patch', `${subEventsUrl()}/${world.subEventId}`, { teamFormat: null }).expect(422)).body.error.code).toBe('TEAM_FORMAT_REQUIRED');
  });

  it('a group draw refuses best-placed slots, and the tie format locks once a draft draw exists', async () => {
    const preview = `${API}/sub-events/${groupWorld.subEventId}/draws/preview`;
    const params = { kind: 'GROUP', groupCount: 2, advancePerGroup: 1 };
    const refused = await write('post', preview, { ...params, bestPlacedCount: 1 }).expect(422);
    expect(refused.body.error.code).toBe('TEAM_BEST_PLACED_NOT_SUPPORTED');
    await kit.admin.write('post', preview, admin, params).expect(200);
    await write('post', `${API}/sub-events/${groupWorld.subEventId}/draws`, params).expect(201);
    const url = `${API}/events/${groupWorld.eventId}/sub-events/${groupWorld.subEventId}`;
    expect((await write('patch', url, { teamFormat: 'FOUR_SINGLES_ONE_DOUBLES' }).expect(409)).body.error.code).toBe('SUB_EVENT_HAS_DRAFT_DRAW');
    await write('patch', url, { teamFormat: 'FIVE_SINGLES' }).expect(200);
  });

  it('refuses a player entry on a TEAM sub-event and offers no seed suggestion', async () => {
    const [playerId] = await createTeamPlayers(kit.admin, world, 1);
    const res = await write('post', `${API}/sub-events/${world.subEventId}/entries`, { playerIds: [playerId] }).expect(422);
    expect(res.body.error.code).toBe('USE_TEAM_ENTRY');
    const seeds = await write('post', `${API}/sub-events/${world.subEventId}/entries/suggest-seeds`, {}).expect(200);
    expect(seeds.body.data).toEqual({ available: false, suggestions: [] });
  });

  it('online registration hides TEAM sub-events and refuses a submit', async () => {
    const ms = await kit.prisma.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    await write('post', subEventsUrl(), { disciplineId: ms.id, format: 'KNOCKOUT' }).expect(201);
    await openEventForRegistration(kit.prisma, world.eventId);
    const slug = (await kit.prisma.event.findUniqueOrThrow({ where: { id: world.eventId }, select: { slug: true } })).slug;
    const visitor = await kit.visitor('team');
    const context = await kit.get(`events/${slug}/registration`, visitor.cookie).expect(200);
    const kinds = context.body.data.subEvents.map((s: { competitorKind: string }) => s.competitorKind);
    expect(kinds).toContain('SINGLES');
    expect(kinds).not.toContain('TEAM');
    const [playerId] = await createTeamPlayers(kit.admin, world, 1);
    const submit = await kit.post(PUBLIC_ACCOUNT_ROUTES.registrations, { subEventId: world.subEventId, playerIds: [playerId], locale: 'vi' }, visitor.cookie).expect(422);
    expect(submit.body.error.code).toBe('TEAM_REGISTRATION_UNSUPPORTED');
  });

  it('the import row mapper refuses rows of a TEAM sub-event', async () => {
    const file = path.resolve(import.meta.dirname, '../../worker/src/import/entry-row-mapper.ts');
    const { mapEntryRow } = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as { mapEntryRow: MapEntryRow };
    const info = { id: world.subEventId, code: 'MT', competitorKind: 'TEAM', genderRule: 'MEN', hasQualifying: false, maxEntries: null, category: null };
    const parsed = mapEntryRow({ subEventCode: 'MT', player1Name: 'Nguyễn Văn A' }, new Map([['MT', info]]), 2026);
    expect(parsed.errors).toContain('Nội dung đồng đội không nhập từ Excel, hãy thêm đội ở Danh sách đăng ký');
  });

  it('the import template does not offer TEAM sub-events', async () => {
    const chunks: Buffer[] = [];
    const parse = (res: NodeJS.ReadableStream, done: (error: Error | null, body?: Buffer) => void) => {
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    };
    const res = await kit.admin.http.get(`${API}/imports/template?eventId=${world.eventId}`).set('Cookie', admin).buffer(true).parse(parse as never).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as never);
    const cells = workbook.worksheets.filter((sheet) => ['Hướng dẫn', 'Mã nội dung'].includes(sheet.name)).flatMap((sheet) => (sheet.getSheetValues().filter(Boolean) as unknown[][]).flat().map(String));
    const codes = await kit.prisma.subEvent.findMany({ where: { eventId: world.eventId }, select: { code: true, discipline: { select: { competitorKind: true } } } });
    for (const { code, discipline } of codes) {
      expect(cells.some((cell) => cell === code || cell.startsWith(`${code} - `)), code).toBe(discipline.competitorKind !== 'TEAM');
    }
  });
});
