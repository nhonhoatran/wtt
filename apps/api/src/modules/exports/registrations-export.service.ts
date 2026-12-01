import { Injectable, NotFoundException } from '@nestjs/common';
import { registrationPaymentState, toAnswers, type RegistrationPaymentState, type RegistrationQuestion } from '@kamito/shared';
import type ExcelJS from 'exceljs';
import type { Response } from 'express';
import { AuditService } from '../../common/audit/audit.service.js';
import { readEventQuestions } from '../events/stored-registration-questions.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { compareSubEvents } from '../sub-events/sub-event-order.js';
import { abortDownload, startWorkbook, styleHeader } from './xlsx-stream.js';

const PAGE = 500;
const FIXED_HEADERS = ['Mã chuyển khoản', 'Trạng thái', 'Thanh toán', 'VĐV', 'Người đăng ký', 'Email', 'Ngày gửi'];
const FIXED_WIDTHS = [16, 14, 18, 36, 24, 30, 20];
const STATUS_LABELS = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', CANCELLED: 'Đã hủy' } as const;
// Same words as the admin inbox tags; an unpaid row the sweep cancelled reads "Hết hạn" there too.
const PAYMENT_LABELS: Record<RegistrationPaymentState | 'FREE' | 'EXPIRED', string> = {
  FREE: 'Miễn phí',
  AWAITING: 'Chờ chuyển khoản',
  PAID: 'Đã thanh toán',
  UNPAID: 'Chưa thanh toán',
  EXPIRED: 'Hết hạn',
  REFUND_NEEDED: 'Cần hoàn tiền',
  REFUNDED: 'Đã hoàn tiền',
};

const paymentLabel = (row: Parameters<typeof registrationPaymentState>[0] & { cancelReason: string | null }): string => {
  const state = registrationPaymentState(row) ?? 'FREE';
  return PAYMENT_LABELS[state === 'UNPAID' && row.cancelReason === 'PAYMENT_EXPIRED' ? 'EXPIRED' : state];
};
const BAD_SHEET_NAME_CHARS = /[\\/?*[\]:]/g;

interface Column {
  id: string;
  header: string;
}

/** Excel xlsx of the online registrations, one sheet per sub-event, with one column per registration question. Contains personal data: admin route only. */
@Injectable()
export class RegistrationsExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async stream(eventId: string, subEventId: string | undefined, res: Response): Promise<void> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, select: { slug: true, timezone: true, registrationQuestions: true } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Không tìm thấy giải đấu' });
    const subEvents = await this.prisma.subEvent.findMany({
      where: { eventId, ...(subEventId && { id: subEventId }) },
      select: { id: true, code: true, order: true },
    });
    subEvents.sort(compareSubEvents);
    if (subEventId && subEvents.length === 0) throw new NotFoundException({ code: 'SUB_EVENT_NOT_FOUND', message: 'Không tìm thấy nội dung thi đấu' });

    const questions = readEventQuestions(eventId, event.registrationQuestions);
    const workbook = startWorkbook(res, `dang-ky-online-${event.slug}.xlsx`);
    try {
      const used = new Set<string>();
      let total = 0;
      for (const subEvent of subEvents) {
        const columns = await this.questionColumns(subEvent.id, questions);
        const sheet = workbook.addWorksheet(sheetName(subEvent.code, used), { views: [{ state: 'frozen', ySplit: 1 }] });
        sheet.columns = [...FIXED_WIDTHS, ...columns.map(() => 28)].map((width) => ({ width }));
        const header = sheet.addRow([...FIXED_HEADERS, ...columns.map((column) => column.header)]);
        styleHeader(header);
        header.commit();
        total += await this.writeRows(sheet, subEvent.id, columns, event.timezone);
        sheet.commit();
      }
      if (subEvents.length === 0) workbook.addWorksheet('Đăng ký').commit();
      // Counts only, never answers or contacts. Written before the file is closed: a failed audit leaves a truncated, unusable download.
      await this.audit.record({ action: 'registration.export', entity: 'Event', entityId: eventId, after: { subEventId: subEventId ?? null, rows: total } });
      await workbook.commit();
    } catch (error) {
      abortDownload(res, error);
    }
  }

  /** Current questions in their order, then the questions that were removed since (their answers keep the label they were given under). */
  private async questionColumns(subEventId: string, current: RegistrationQuestion[]): Promise<Column[]> {
    const known = new Set(current.map((question) => question.id));
    const columns: Column[] = current.map((question) => ({ id: question.id, header: question.label }));
    const removed = await this.prisma.$queryRaw<{ id: string; label: string }[]>`
      SELECT DISTINCT ON (item->>'questionId') item->>'questionId' AS id, item->>'label' AS label
      FROM "Registration", jsonb_array_elements("answers") AS item
      WHERE "subEventId" = ${subEventId} AND "answers" IS NOT NULL
      ORDER BY item->>'questionId', "createdAt" DESC`;
    const gone = removed.filter(({ id }) => id && !known.has(id)).map(({ id, label }) => ({ id, header: `${label} (đã xóa)` }));
    columns.push(...gone.sort((a, b) => (a.header < b.header ? -1 : a.header > b.header ? 1 : 0)));
    return columns;
  }

  /** Pages one sub-event by a (createdAt, id) order with an id cursor. */
  private async writeRows(sheet: ExcelJS.Worksheet, subEventId: string, columns: Column[], timezone: string): Promise<number> {
    let written = 0;
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.registration.findMany({
        where: { subEventId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: PAGE,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: {
          id: true,
          status: true,
          paymentCode: true,
          feeVnd: true,
          paidAt: true,
          refundedAt: true,
          cancelReason: true,
          createdAt: true,
          answers: true,
          registrant: { select: { name: true, email: true } },
          partnerFullName: true,
          playerA: { select: { fullName: true } },
          playerB: { select: { fullName: true } },
        },
      });
      for (const row of rows) {
        const answers = new Map(toAnswers(row.answers).map((answer) => [answer.questionId, answer.value]));
        const typed = !row.playerB && row.status === 'PENDING' && row.partnerFullName ? `${row.partnerFullName} (chưa có hồ sơ)` : undefined;
        const players = [row.playerA.fullName, row.playerB?.fullName ?? typed].filter(Boolean).join(' / ');
        sheet
          .addRow([
            row.paymentCode ?? '',
            STATUS_LABELS[row.status],
            paymentLabel(row),
            players,
            row.registrant.name,
            row.registrant.email,
            row.createdAt.toLocaleString('sv-SE', { timeZone: timezone }),
            ...columns.map((column) => cell(answers.get(column.id))),
          ])
          .commit();
      }
      written += rows.length;
      if (rows.length < PAGE) break;
      cursor = rows[rows.length - 1]!.id;
    }
    return written;
  }
}

/** Strings only: a phone number keeps its leading zero and nothing is ever read as a formula. */
const cell = (value: string | boolean | undefined): string => (value === undefined ? '' : value === true ? 'Có' : value === false ? 'Không' : stripNoncharacters(value));

/** U+FFFE/U+FFFF in a row stored before the check existed would make the sheet XML invalid. */
const stripNoncharacters = (value: string): string => value.replace(/[\uFFFE\uFFFF]/g, '');

/** Excel sheet names: at most 31 characters, none of \ / ? * [ ] :, unique per workbook. */
function sheetName(code: string, used: Set<string>): string {
  const base = (code.replace(BAD_SHEET_NAME_CHARS, '_').trim() || 'Sheet').slice(0, 28);
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base}-${n}`;
  used.add(name.toLowerCase());
  return name;
}
