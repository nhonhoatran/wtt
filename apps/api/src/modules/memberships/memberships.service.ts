import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { lockPlayersForUpdate, type Membership, type Prisma } from '@kamito/db';
import { membershipSettings, type AdminMembershipBulkResult, type AdminMembershipRow, type MembershipStatusName } from '@kamito/shared';
import { AuditService, type AuditEntry } from '../../common/audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { toMembershipRow } from './membership-view.js';

type Tx = Prisma.TransactionClient;
type Change = { status: 'PAID'; paidAt: Date; note?: string } | { status: 'WAIVED'; note: string } | { status: 'PENDING' };
type Target = { playerId: string; year: number };

const ACTION = { PAID: 'membership.paid', WAIVED: 'membership.waive', PENDING: 'membership.undo' } as const;
const DAY_MS = 86_400_000;

/** A day written YYYY-MM-DD is noon in Vietnam time (the BTC office clock); absent means now. A day more than a day ahead is refused. */
export function paidAtOf(day: string | undefined, now: Date = new Date()): Date {
  if (!day) return now;
  const at = new Date(`${day}T12:00:00+07:00`);
  if (at.getTime() > now.getTime() + DAY_MS) {
    throw new UnprocessableEntityException({ code: 'VALIDATION_FAILED', message: 'Ngày đóng không được ở tương lai', fields: { paidAt: 'future' } });
  }
  return at;
}

const playerMissing = () => new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });
const playerMerged = () => new ConflictException({ code: 'PLAYER_MERGED', message: 'Hồ sơ này đã được gộp vào hồ sơ khác' });

/**
 * Admin writes of annual membership. Every write holds the Player row lock (the same first lock a merge or a visitor's code request
 * takes), so two admins, a bulk and a visitor never interleave on one (player, year). A repeat of the same status answers 200 with no audit row.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
  ) {}

  async mark(adminId: string, target: Target, change: Change): Promise<{ data: AdminMembershipRow; changed: boolean }> {
    const fee = await this.settings.get(membershipSettings.membershipFeeVnd);
    return this.prisma.$transaction(async (tx) => {
      const [player] = await this.lockPlayers(tx, [target.playerId]);
      const { entry, row } = await this.apply(tx, adminId, target, change, fee);
      if (entry) await this.audit.record(entry, tx);
      return { data: toMembershipRow(player!, target.year, row), changed: entry !== null };
    });
  }

  /** All-or-nothing: one transaction, players locked in id order, duplicate ids counted once. */
  async bulk(adminId: string, year: number, playerIds: string[], change: Change): Promise<{ data: AdminMembershipBulkResult }> {
    const ids = [...new Set(playerIds)];
    const fee = await this.settings.get(membershipSettings.membershipFeeVnd);
    return this.prisma.$transaction(async (tx) => {
      await this.lockPlayers(tx, ids);
      const entries: AuditEntry[] = [];
      for (const playerId of ids) {
        const { entry } = await this.apply(tx, adminId, { playerId, year }, change, fee);
        if (entry) entries.push(entry);
      }
      await this.audit.recordMany(entries, tx);
      return { data: { changed: entries.length, unchanged: ids.length - entries.length } };
    });
  }

  private async lockPlayers(tx: Tx, ids: string[]) {
    const players = await lockPlayersForUpdate(tx, ids);
    if (players.length !== new Set(ids).size) throw playerMissing();
    if (players.some((player) => player.mergedIntoId)) throw playerMerged();
    return players;
  }

  /** Writes one row when the status really changes; the audit entry is null for a repeat. */
  private async apply(tx: Tx, adminId: string, { playerId, year }: Target, change: Change, fee: number) {
    const existing = await tx.membership.findUnique({ where: { playerId_year: { playerId, year } } });
    const noop = existing ? existing.status === change.status : change.status === 'PENDING';
    if (noop) return { entry: null, row: existing };
    const fields = this.fieldsOf(change, adminId);
    const row = existing
      ? await tx.membership.update({ where: { id: existing.id }, data: fields })
      : await tx.membership.create({ data: { playerId, year, amountVnd: fee, ...fields } });
    return { entry: this.auditOf(row, existing, change), row };
  }

  private fieldsOf(change: Change, adminId: string) {
    if (change.status === 'PAID') return { status: 'PAID' as const, paidAt: change.paidAt, confirmedById: adminId, note: change.note ?? null };
    if (change.status === 'WAIVED') return { status: 'WAIVED' as const, paidAt: null, confirmedById: adminId, note: change.note };
    return { status: 'PENDING' as const, paidAt: null, confirmedById: null, note: null };
  }

  private auditOf(row: Membership, before: Membership | null, change: Change): AuditEntry {
    const status: MembershipStatusName = change.status;
    return {
      action: ACTION[status],
      entity: 'Membership',
      entityId: row.id,
      before: { status: before?.status ?? 'NONE' },
      after: { status: row.status, playerId: row.playerId, year: row.year, amountVnd: row.amountVnd },
      reason: change.status === 'PENDING' ? undefined : change.note,
    };
  }
}
