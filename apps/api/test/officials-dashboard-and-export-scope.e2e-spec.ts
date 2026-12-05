import ExcelJS from 'exceljs';
import { todayInTimezone } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { createUmpire } from './support/officials-fixtures.js';
import { createSchedulingFixture, type SchedulingFixture } from './support/scheduling-fixtures.js';

const PENDING = `${API}/dashboard/pending-matches`;
const SWITCH = `${API}/settings/exports.umpireColumn`;
const TIMEZONE = 'Asia/Ho_Chi_Minh';
const HOUR = 3_600_000;
const day = (offset: number) => new Date(new Date(`${todayInTimezone(TIMEZONE)}T00:00:00Z`).getTime() + offset * 24 * HOUR);
const binary = (res: NodeJS.ReadableStream, done: (error: Error | null, body?: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('umpire scope of the pending list and umpire column of the exports (real Postgres)', () => {
  let kit: AuthTestKit;
  let sf: SchedulingFixture;
  const cookies = {} as Record<'admin' | 'operator' | 'chief' | 'umpire' | 'idle', string>;
  let perMatch: string;
  let viaTable: string;
  let noUmpire: string;
  let official: string;

  const ids = (body: { data: { id: string; eventId: string }[] }) => body.data.filter((row) => row.eventId === sf.fx.eventId).map((row) => row.id);
  const download = async (path: string, cookie = cookies.admin) => {
    const res = await kit.http.get(`${API}/exports/${path}?eventId=${sf.fx.eventId}`).set('Cookie', cookie).buffer(true).parse(binary as never).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as never);
    return workbook.worksheets[0]!;
  };
  const headers = (sheet: ExcelJS.Worksheet) => (sheet.getRow(1).values as unknown[]).slice(1).map(String);
  const cellByMatch = (sheet: ExcelJS.Worksheet, matchNoCol: number, matchId: string, matchNo: Map<string, number>) => {
    for (let r = 2; r <= sheet.rowCount; r++) {
      if (Number(sheet.getRow(r).getCell(matchNoCol).value) === matchNo.get(matchId)) return sheet.getRow(r).getCell(sheet.getRow(1).cellCount).value;
    }
    return undefined;
  };

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    cookies.admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    cookies.operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    cookies.chief = await kit.signIn(await createUmpire(kit, 'Chief Scope', 'CHIEF_REFEREE'));
    const mine = await createUmpire(kit, 'Ump Mine');
    const other = await createUmpire(kit, 'Ump Frozen');
    cookies.umpire = await kit.signIn(mine);
    cookies.idle = await kit.signIn(await createUmpire(kit, 'Ump Idle'));
    sf = await createSchedulingFixture(kit, cookies.admin);

    const eventId = sf.fx.eventId;
    await kit.prisma.event.update({ where: { id: eventId }, data: { timezone: TIMEZONE, startDate: day(-1), endDate: day(1) } });
    const [tableA, tableB] = sf.tableIds as [string, string];
    const session = await kit.prisma.eventSession.create({
      data: {
        eventId, venueId: sf.venueId, date: day(0), code: 'S01', startTime: new Date('1970-01-01T01:00:00Z'),
        tables: { create: [{ tableId: tableA, order: 0 }, { tableId: tableB, order: 1, umpireUserId: mine.id }] },
      },
    });
    const now = Date.now();
    const place = (id: string, tableId: string, offset: number, data: object = {}) =>
      kit.prisma.match.update({ where: { id }, data: { sessionId: session.id, tableId, scheduledAt: new Date(now + offset * HOUR), ...data } });
    [perMatch, viaTable, noUmpire, official] = [sf.singles[0]!.id, sf.singles[1]!.id, sf.singles[2]!.id, sf.singles[3]!.id];
    await place(perMatch, tableA, -2, { umpireUserId: mine.id });
    await place(viaTable, tableB, -1);
    await place(noUmpire, tableA, 1);
    await place(official, tableB, -3, { status: 'OFFICIAL', resultType: 'NORMAL', games1: 3, games2: 0, winnerSide: 1, officialAt: new Date(now), umpireUserId: other.id });
  }, 180_000);

  afterAll(async () => {
    if (kit) await kit.write('delete', SWITCH, cookies.admin).catch(() => undefined);
    await sf?.cleanup();
    await kit?.close();
  });

  describe('pending matches', () => {
    it('shows an umpire exactly the matches they may enter (chosen for them and inherited from their table)', async () => {
      const body = (await kit.get(`${PENDING}?pageSize=100`, cookies.umpire).expect(200)).body;
      expect(ids(body).sort()).toEqual([perMatch, viaTable].sort());
      expect(body.total).toBe(ids(body).length);
    });

    it('shows an umpire with no assignment nothing', async () => {
      const body = (await kit.get(`${PENDING}?pageSize=100`, cookies.idle).expect(200)).body;
      expect(body).toMatchObject({ data: [], total: 0 });
    });

    it.each(['admin', 'operator', 'chief'] as const)('still shows %s every open match of today', async (who) => {
      const body = (await kit.get(`${PENDING}?pageSize=100`, cookies[who]).expect(200)).body;
      expect(ids(body)).toEqual([perMatch, viaTable, noUmpire]);
    });

    it('pages follow the scope', async () => {
      const first = (await kit.get(`${PENDING}?page=1&pageSize=1`, cookies.umpire).expect(200)).body;
      const second = (await kit.get(`${PENDING}?page=2&pageSize=1`, cookies.umpire).expect(200)).body;
      const third = (await kit.get(`${PENDING}?page=3&pageSize=1`, cookies.umpire).expect(200)).body;
      expect(first.total).toBe(2);
      expect([first.data[0].id, second.data[0].id]).toEqual([perMatch, viaTable]);
      expect(third.data).toEqual([]);
    });
  });

  describe('exports', () => {
    const SCHEDULE_HEADERS = ['Ngày', 'Buổi', 'Giờ', 'Bàn', 'Thứ tự', 'Mã trận', 'Nội dung', 'Vòng', 'Bảng', 'Bên 1', 'CLB bên 1', 'Bên 2', 'CLB bên 2', 'Trạng thái'];
    const RESULT_HEADERS = ['Mã trận', 'Nội dung', 'Vòng', 'Bảng', 'Bên 1', 'Bên 2', 'Số ván bên 1', 'Số ván bên 2', 'Điểm từng ván', 'Bên thắng', 'Loại kết quả', 'Ngày chốt'];
    let matchNo: Map<string, number>;
    beforeAll(async () => {
      const rows = await kit.prisma.match.findMany({ where: { eventId: sf.fx.eventId }, select: { id: true, matchNo: true } });
      matchNo = new Map(rows.map((r) => [r.id, r.matchNo]));
    });

    it('with the switch off keeps today\'s columns for ADMIN, RESULTS_OPERATOR and UMPIRE', async () => {
      for (const who of ['admin', 'operator', 'umpire'] as const) {
        expect(headers(await download('schedule', cookies[who]))).toEqual(SCHEDULE_HEADERS);
        expect(headers(await download('results', cookies[who]))).toEqual(RESULT_HEADERS);
      }
    });

    it('with the switch on appends only the umpire column, per match, per table, frozen at confirm, or empty', async () => {
      await kit.write('put', SWITCH, cookies.admin, { value: true }).expect(200);
      for (const who of ['admin', 'operator', 'umpire'] as const) {
        const schedule = await download('schedule', cookies[who]);
        expect(headers(schedule)).toEqual([...SCHEDULE_HEADERS, 'Trọng tài']);
        expect(cellByMatch(schedule, 6, perMatch, matchNo)).toBe('Ump Mine');
        expect(cellByMatch(schedule, 6, viaTable, matchNo)).toBe('Ump Mine');
        expect(cellByMatch(schedule, 6, official, matchNo)).toBe('Ump Frozen');
        expect(cellByMatch(schedule, 6, noUmpire, matchNo) ?? '').toBe('');
        const results = await download('results', cookies[who]);
        expect(headers(results)).toEqual([...RESULT_HEADERS, 'Trọng tài']);
        expect(cellByMatch(results, 1, official, matchNo)).toBe('Ump Frozen');
      }
    });

    it('never changes the entries and registrations headers', async () => {
      const entries = (state: string) => download('entries').then((s) => [state, headers(s)]);
      const registrations = (state: string) => download('registrations').then((s) => [state, headers(s)]);
      const on = [await entries('on'), await registrations('on')].map(([, h]) => h);
      await kit.write('delete', SWITCH, cookies.admin).expect(200);
      const off = [await entries('off'), await registrations('off')].map(([, h]) => h);
      expect(on).toEqual(off);
      expect((on[0] as string[]).includes('Trọng tài')).toBe(false);
    });

    it('leaves no stored switch behind', async () => {
      await kit.write('delete', SWITCH, cookies.admin).expect(200);
      expect(await kit.prisma.appSetting.count({ where: { key: 'exports.umpireColumn' } })).toBe(0);
    });
  });
});
