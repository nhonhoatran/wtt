import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { lockPlayersForUpdate, type Prisma } from '@kamito/db';
import { todayInTimezone, type PlayerUnitStintBody, type PlayerUnitStintView, type UpdatePlayerUnitStintBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { formatDateOnly, parseDateOnly } from '../events/date-only.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { profileSlugs } from '../revalidation/public-tag-context.js';
import { assertUsableUnit } from './assert-usable-unit.js';
import { UNIT_BRIEF_SELECT, toUnitBrief } from './unit-brief.js';
import { clashesWithOthers, planTransfer, type StintSpan } from './unit-stint-rules.js';

type Tx = Prisma.TransactionClient;

const STINT_SELECT = { id: true, unitId: true, fromDate: true, toDate: true, note: true, unit: { select: UNIT_BRIEF_SELECT } } as const;
type StintRow = Prisma.PlayerUnitHistoryGetPayload<{ select: typeof STINT_SELECT }>;

const toSpan = (row: Pick<StintRow, 'id' | 'fromDate' | 'toDate'>): StintSpan => ({
  id: row.id,
  fromDate: formatDateOnly(row.fromDate),
  toDate: row.toDate ? formatDateOnly(row.toDate) : null,
});

export function toStintView(row: StintRow): PlayerUnitStintView {
  return { id: row.id, unit: toUnitBrief(row.unit)!, fromDate: formatDateOnly(row.fromDate), toDate: row.toDate ? formatDateOnly(row.toDate) : null, note: row.note };
}

const audited = (row: StintRow) => ({ playerUnitHistoryId: row.id, unitId: row.unitId, fromDate: formatDateOnly(row.fromDate), toDate: row.toDate ? formatDateOnly(row.toDate) : null, note: row.note });

const playerNotFound = () => new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });
const merged = () => new ConflictException({ code: 'PLAYER_MERGED', message: 'Hồ sơ này đã được gộp vào hồ sơ khác, không sửa được' });
const stintNotFound = () => new NotFoundException({ code: 'UNIT_STINT_NOT_FOUND', message: 'Không tìm thấy dòng lịch sử đơn vị' });
/** Stints are dated in Vietnam time; a date after today would make the new unit "current" before it starts. */
const STINT_TIMEZONE = 'Asia/Ho_Chi_Minh';
function assertNotFuture(field: 'fromDate' | 'toDate', date: string, label: string): void {
  if (date > todayInTimezone(STINT_TIMEZONE)) throw fieldError(field, `${label} không được sau hôm nay`);
}
const overlap = (message: string) => new UnprocessableEntityException({ code: 'UNIT_STINT_OVERLAP', message, fields: { fromDate: message } });

/** Dated unit stints of a player; every write locks the Player row (lock order #5) and is audited. */
@Injectable()
export class PlayerUnitHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
  ) {}

  async list(playerId: string): Promise<PlayerUnitStintView[]> {
    if (!(await this.prisma.player.findUnique({ where: { id: playerId }, select: { id: true } }))) throw playerNotFound();
    const rows = await this.prisma.playerUnitHistory.findMany({ where: { playerId }, select: STINT_SELECT, orderBy: [{ fromDate: 'desc' }, { id: 'asc' }] });
    return rows.map(toStintView);
  }

  /** Transfer: the new unit starts on `fromDate`; the open stint, if any, is closed the day before. */
  async transfer(playerId: string, body: PlayerUnitStintBody) {
    return this.write(playerId, async (tx) => {
      await assertUsableUnit(tx, body.unitId);
      assertNotFuture('fromDate', body.fromDate, 'Ngày bắt đầu');
      const stints = await this.loadSpans(tx, playerId);
      const plan = planTransfer(stints, body.fromDate);
      const open = await tx.playerUnitHistory.findFirst({ where: { playerId, toDate: null }, select: { unitId: true } });
      if (open?.unitId === body.unitId) throw fieldError('unitId', 'VĐV đang thuộc đơn vị này');
      if (!plan.ok) throw overlap('Ngày bắt đầu trùng hoặc nằm trước các giai đoạn đơn vị đã có');
      if (plan.closeOpenId) await tx.playerUnitHistory.update({ where: { id: plan.closeOpenId }, data: { toDate: parseDateOnly(plan.closeAt!) } });
      const row = await tx.playerUnitHistory.create({
        data: { playerId, unitId: body.unitId, fromDate: parseDateOnly(body.fromDate), note: body.note ?? null },
        select: STINT_SELECT,
      });
      await this.audit.record(
        { action: 'player.unit.add', entity: 'Player', entityId: playerId, after: { ...audited(row), ...(plan.closeOpenId && { closedStintId: plan.closeOpenId, closedAt: plan.closeAt }) } },
        tx,
      );
      return toStintView(row);
    });
  }

  /** Data correction of one stint. */
  async update(playerId: string, stintId: string, body: UpdatePlayerUnitStintBody) {
    return this.write(playerId, async (tx) => {
      const current = await this.loadStint(tx, playerId, stintId);
      if (body.unitId !== undefined && body.unitId !== current.unitId) await assertUsableUnit(tx, body.unitId);
      const next = {
        id: stintId,
        fromDate: body.fromDate ?? formatDateOnly(current.fromDate),
        toDate: body.toDate === undefined ? (current.toDate ? formatDateOnly(current.toDate) : null) : body.toDate,
      };
      if (body.fromDate !== undefined) assertNotFuture('fromDate', body.fromDate, 'Ngày bắt đầu');
      if (body.toDate) assertNotFuture('toDate', body.toDate, 'Ngày kết thúc');
      if (next.toDate !== null && next.toDate < next.fromDate) throw fieldError('toDate', 'Ngày kết thúc phải từ ngày bắt đầu trở đi');
      if (clashesWithOthers(await this.loadSpans(tx, playerId), next)) throw overlap('Khoảng ngày trùng với giai đoạn đơn vị khác của VĐV');
      const row = await tx.playerUnitHistory.update({
        where: { id: stintId },
        data: {
          ...(body.unitId !== undefined && { unitId: body.unitId }),
          fromDate: parseDateOnly(next.fromDate),
          toDate: next.toDate === null ? null : parseDateOnly(next.toDate),
          ...(body.note !== undefined && { note: body.note }),
        },
        select: STINT_SELECT,
      });
      await this.audit.record({ action: 'player.unit.update', entity: 'Player', entityId: playerId, before: audited(current), after: audited(row) }, tx);
      return toStintView(row);
    });
  }

  async remove(playerId: string, stintId: string) {
    return this.write(playerId, async (tx) => {
      const current = await this.loadStint(tx, playerId, stintId);
      await tx.playerUnitHistory.delete({ where: { id: stintId } });
      await this.audit.record({ action: 'player.unit.remove', entity: 'Player', entityId: playerId, before: audited(current) }, tx);
      return { id: stintId };
    });
  }

  /** Locks the player, refuses merged profiles, runs the change and queues the profile refresh. */
  private write<T>(playerId: string, work: (tx: Tx) => Promise<T>) {
    return this.committed.run(async (tx) => {
      const [locked] = await lockPlayersForUpdate(tx, [playerId]);
      if (!locked) throw playerNotFound();
      if (locked.mergedIntoId) throw merged();
      const data = await work(tx);
      const player = await tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { id: true, slug: true } });
      return { data, tags: () => CACHE_TAGS['player.update']({ playerSlugs: profileSlugs(player), events: [] }) };
    });
  }

  private async loadSpans(tx: Tx, playerId: string): Promise<StintSpan[]> {
    return (await tx.playerUnitHistory.findMany({ where: { playerId }, select: { id: true, fromDate: true, toDate: true } })).map(toSpan);
  }

  private async loadStint(tx: Tx, playerId: string, stintId: string): Promise<StintRow> {
    const row = await tx.playerUnitHistory.findFirst({ where: { id: stintId, playerId }, select: STINT_SELECT });
    if (!row) throw stintNotFound();
    return row;
  }
}
