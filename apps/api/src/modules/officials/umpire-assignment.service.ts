import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { isUuid } from '../../common/crud/prisma-list-query.js';
import { matchNotFound, matchStateInvalid } from '../match-results/match-result-errors.js';
import { MatchQueryService } from '../matches/match-query.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockScheduleScope } from '../scheduling/schedule-locks.js';
import { SCHEDULE_TX_TIMEOUT_MS } from '../scheduling/schedule-tx.js';
import { SESSION_INCLUDE, toSessionView } from '../sessions/session-view.js';

type Db = Pick<Prisma.TransactionClient, 'user' | 'eventSessionTable'>;

const officialInactive = () =>
  new UnprocessableEntityException({ code: 'OFFICIAL_INACTIVE', message: 'Người dùng không tồn tại hoặc đã bị khóa', fields: { userId: 'Chọn người dùng đang hoạt động' } });

const tableNotInSession = () => new NotFoundException({ code: 'SESSION_TABLE_NOT_FOUND', message: 'Bàn không thuộc buổi này' });

const alreadyAtTable = (name: string, table: string) =>
  new ConflictException({ code: 'UMPIRE_ALREADY_AT_TABLE', message: `${name} đang làm trọng tài ${table} trong buổi này`, fields: { userId: 'Đã làm trọng tài bàn khác trong buổi này' } });

/** Writes who umpires a table of a session, or one match. Assignments never touch Match.version or any public tag. */
@Injectable()
export class UmpireAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly query: MatchQueryService,
  ) {}

  async setTableUmpire(eventId: string, sessionId: string, tableId: string, userId: string | null) {
    const session = await this.prisma.eventSession.findFirst({ where: { id: sessionId, eventId }, select: { event: { select: { timezone: true } } } });
    if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Không tìm thấy buổi thi đấu' });
    try {
      const view = await this.prisma.$transaction(
        async (tx) => {
          await lockScheduleScope(tx, { sessionIds: [sessionId] });
          const current = await tx.eventSessionTable.findUnique({ where: { sessionId_tableId: { sessionId, tableId } }, select: { umpireUserId: true } });
          if (!current) throw tableNotInSession();
          if (userId) {
            const user = await this.requireActive(tx, userId);
            const other = await this.otherTableOf(tx, sessionId, tableId, userId);
            if (other) throw alreadyAtTable(user.name, other);
          }
          await tx.eventSessionTable.update({ where: { sessionId_tableId: { sessionId, tableId } }, data: { umpireUserId: userId } });
          await this.audit.record(
            { action: 'session.umpire.set', entity: 'EventSession', entityId: sessionId, before: { tableId, umpireUserId: current.umpireUserId }, after: { tableId, umpireUserId: userId } },
            tx,
          );
          const fresh = await tx.eventSession.findUniqueOrThrow({ where: { id: sessionId }, include: SESSION_INCLUDE });
          return toSessionView(fresh, session.event.timezone);
        },
        { timeout: SCHEDULE_TX_TIMEOUT_MS },
      );
      return { data: view };
    } catch (error) {
      // Two assignments racing for the same person: @@unique([sessionId, umpireUserId]) is the final guard.
      if (userId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const [user, other] = await Promise.all([this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } }), this.otherTableOf(this.prisma, sessionId, tableId, userId)]);
        throw alreadyAtTable(user?.name ?? '', other ?? '');
      }
      throw error;
    }
  }

  /** `userId: null` hands the match back to the umpire of its table. Refused once the result is official. */
  async setMatchUmpire(matchId: string, userId: string | null) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Match" WHERE "id" = ${matchId} FOR UPDATE`;
      const current = await tx.match.findUnique({ where: { id: matchId }, select: { umpireUserId: true, isVoided: true, resultType: true } });
      if (!current) throw matchNotFound();
      if (current.isVoided || current.resultType === 'BYE') {
        throw new UnprocessableEntityException({ code: 'MATCH_STATE_INVALID', message: 'Trận này không có trọng tài để chỉ định' });
      }
      if (userId) await this.requireActive(tx, userId);
      const updated = await tx.match.updateMany({ where: { id: matchId, status: { not: 'OFFICIAL' } }, data: { umpireUserId: userId } });
      if (updated.count === 0) throw matchStateInvalid('Trận đã chốt kết quả, không đổi trọng tài');
      await this.audit.record({ action: 'match.umpire.set', entity: 'Match', entityId: matchId, before: { umpireUserId: current.umpireUserId }, after: { umpireUserId: userId } }, tx);
    });
    return { data: await this.query.detail(matchId) };
  }

  private async requireActive(db: Pick<Db, 'user'>, userId: string): Promise<{ name: string }> {
    if (!isUuid(userId)) throw officialInactive();
    const user = await db.user.findFirst({ where: { id: userId, isActive: true }, select: { name: true } });
    if (!user) throw officialInactive();
    return user;
  }

  /** Display name of another table of the session the person already umpires, if any. */
  private async otherTableOf(db: Pick<Db, 'eventSessionTable'>, sessionId: string, tableId: string, userId: string): Promise<string | null> {
    const row = await db.eventSessionTable.findFirst({
      where: { sessionId, umpireUserId: userId, tableId: { not: tableId } },
      select: { table: { select: { code: true, displayName: true } } },
    });
    return row ? (row.table.displayName ?? row.table.code) : null;
  }
}
