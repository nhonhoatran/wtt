import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Visitor } from './support/public-account-kit.js';
import { binary, QuestionsHarness, SECRET_PHONE } from './support/registration-questions-kit.js';

const PARTNER = { fullName: 'Nguyễn Bạn', gender: 'MALE', birthDate: '2011-03-09', club: 'CLB Mới', consent: true };
const FIXED = ['Mã chuyển khoản', 'Trạng thái', 'Thanh toán', 'VĐV', 'Người đăng ký', 'Email', 'Ngày gửi'];

describe('registration export: columns, partner, order, audit (real Postgres + Redis)', () => {
  let h: QuestionsHarness;

  const download = async (subEventId?: string, cookie = h.admin) => {
    const res = await h.kit.admin.http.get(h.exportUrl(subEventId)).set('Cookie', cookie).buffer(true).parse(binary as never).expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body as never);
    return { res, workbook };
  };
  const cells = (sheet: ExcelJS.Worksheet, row: number) => (sheet.getRow(row).values as unknown[]).slice(1);
  /** The sheet row of one registrant, found by e-mail so specs do not depend on each other. */
  const rowOf = (sheet: ExcelJS.Worksheet, v: Visitor) => {
    for (let n = 2; n <= sheet.rowCount; n += 1) if (cells(sheet, n)[5] === v.email) return cells(sheet, n);
    throw new Error(`no row for ${v.email}`);
  };
  const submitted = async (label: string, code: string, extra: object = {}) => {
    const v = await h.visitor(label);
    const mine = await h.owned(v, label);
    const res = await h.submit(v, code, [mine.id], h.goodAnswers(), extra).expect(201);
    h.regIds.push(res.body.data.id);
    return { v, mine, id: res.body.data.id as string };
  };
  const exportAudits = () => h.kit.prisma.auditLog.findMany({ where: { entityId: h.fx.eventId, action: 'registration.export' }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    h = await QuestionsHarness.start();
  }, 120_000);
  afterAll(async () => {
    if (h) await h.close();
  }, 60_000);

  it('writes a sheet per sub-event with a column per question; admin only, never cached', async () => {
    await h.setQuestions();
    const { v } = await submitted('exp', 'MS');
    const { res, workbook } = await download();
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(workbook.worksheets.map((s) => s.name)).toEqual(expect.arrayContaining(['MS', 'WS']));
    const sheet = workbook.getWorksheet('MS')!;
    expect(cells(sheet, 1)).toEqual([...FIXED, 'Size áo', 'Số điện thoại', 'Ghi chú', 'Đồng ý điều lệ']);
    const row = rowOf(sheet, v);
    expect(row.slice(7)).toEqual(['M', SECRET_PHONE, 'dòng 1\ndòng 2', 'Có']);
    expect(row.slice(1, 3)).toEqual(['Chờ duyệt', 'Miễn phí']);
    expect((await download(h.fx.subEvents.MS)).workbook.worksheets).toHaveLength(1);

    const operator = await h.kit.operatorCookie();
    await h.kit.admin.http.get(h.exportUrl()).set('Cookie', operator).expect(403);
    await h.kit.admin.http.get(h.exportUrl()).expect(401);
    await h.kit.admin.http.get('/api/v1/admin/exports/registrations?eventId=nope').set('Cookie', h.admin).expect(422);
  });

  it('audits each download with counts only', async () => {
    await h.setQuestions();
    const { v } = await submitted('aud', 'WS');
    const before = (await exportAudits()).length;
    await download();
    await download(h.fx.subEvents.WS);
    const [all, one] = (await exportAudits()).slice(before);
    expect(all!.after).toMatchObject({ subEventId: null });
    expect((all!.after as { rows: number }).rows).toBeGreaterThanOrEqual(1);
    expect(one!.after).toEqual({ subEventId: h.fx.subEvents.WS, rows: 1 });
    expect(JSON.stringify([all, one])).not.toContain(SECRET_PHONE);
    expect(JSON.stringify([all, one])).not.toContain(v.email);
    const operator = await h.kit.operatorCookie();
    await h.kit.admin.http.get(h.exportUrl()).set('Cookie', operator).expect(403);
    expect(await exportAudits()).toHaveLength(before + 2);
  });

  it('keeps removed and renamed questions readable under their snapshot label', async () => {
    const [size, phone] = await h.setQuestions();
    const { v } = await submitted('ren', 'MD', { partner: PARTNER });
    await h.patchEvent({ registrationQuestions: [{ ...size!, label: 'Cỡ áo' }, { ...phone!, required: false }] }).expect(200);
    const sheet = (await download(h.fx.subEvents.MD)).workbook.getWorksheet('MD')!;
    expect(cells(sheet, 1).slice(7)).toEqual(['Cỡ áo', 'Số điện thoại', 'Ghi chú (đã xóa)', 'Đồng ý điều lệ (đã xóa)']);
    expect(rowOf(sheet, v).slice(7)).toEqual(['M', SECRET_PHONE, 'dòng 1\ndòng 2', 'Có']);
  });

  it('shows the typed partner of a pending doubles row and strips noncharacters stored earlier', async () => {
    await h.setQuestions();
    const { v, mine, id } = await submitted('typed', 'MD', { partner: PARTNER });
    const bad = h.idOf('Ghi chú');
    await h.kit.prisma.registration.update({ where: { id }, data: { answers: [{ questionId: bad, label: 'Ghi chú', type: 'PARAGRAPH', value: 'a\ufffeb\uffff' }] } });
    const { workbook } = await download(h.fx.subEvents.MD);
    const row = rowOf(workbook.getWorksheet('MD')!, v);
    expect(row[3]).toBe(`${mine.fullName} / Nguyễn Bạn (chưa có hồ sơ)`);
    expect(row[9]).toBe('ab');
  });

  it('labels payments with the admin inbox words, "Hết hạn" for a row the sweep cancelled', async () => {
    await h.setQuestions();
    const awaiting = await submitted('pay-a', 'WS');
    const expired = await submitted('pay-e', 'WS');
    const code = () => `KMT${Array.from({ length: 6 }, () => 'ABCDEFGHJK'[Math.floor(Math.random() * 10)]).join('')}`;
    await h.kit.prisma.registration.update({ where: { id: awaiting.id }, data: { feeVnd: 150_000, paymentCode: code(), paymentDueAt: new Date(Date.now() + 86_400_000) } });
    await h.kit.prisma.registration.update({
      where: { id: expired.id },
      data: { feeVnd: 150_000, paymentCode: code(), paymentDueAt: new Date(Date.now() - 60_000), status: 'CANCELLED', cancelReason: 'PAYMENT_EXPIRED', cancelledAt: new Date() },
    });
    const sheet = (await download(h.fx.subEvents.WS)).workbook.getWorksheet('WS')!;
    expect(rowOf(sheet, awaiting.v)[2]).toBe('Chờ chuyển khoản');
    expect(rowOf(sheet, expired.v).slice(1, 3)).toEqual(['Đã hủy', 'Hết hạn']);
  });

  it('orders sheets like the admin list: order, then code with numbers as numbers', async () => {
    const codes = { WS: 'ZZ-10', MS: 'ZZ-2', XD: 'ZZ-1' } as const;
    for (const [from, code] of Object.entries(codes)) {
      await h.kit.prisma.subEvent.update({ where: { id: h.fx.subEvents[from]! }, data: { code, order: 99 } });
    }
    const { workbook } = await download();
    expect(workbook.worksheets.map((s) => s.name).filter((name) => name.startsWith('ZZ'))).toEqual(['ZZ-1', 'ZZ-2', 'ZZ-10']);
  });
});
