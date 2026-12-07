import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { lockPlayersForUpdate, type Membership, type Prisma } from '@kamito/db';
import {
  isMembershipValid,
  membershipDayOf,
  membershipSettings,
  tournamentSettings,
  type AdminMembershipBulkResult,
  type AdminMembershipRow,
  type MembershipStatusName,
} from '@kamito/shared';
import { AuditService, type AuditEntry } from '../../common/audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { membershipSnapshot } from './membership-snapshot.js';
import { toMembershipRow } from './membership-view.js';

type Tx = Prisma.TransactionClient;
type Change = { status: 'PAID'; paidAt: Date; explicit: boolean; note?: string } | { status: 'WAIVED'; note: string } | { status: 'PENDING' };
/** What a caller asks for; `day` is the typed paid day (YYYY-MM-DD), resolved against the app time zone. */
export type ChangeInput = { status: 'PAID'; day?: string; note?: string } | { status: 'WAIVED'; note: string } | { status: 'PENDING' };
type Target = { playerId: string; year: number };
type Outcome = 'changed' | 'same' | 'skipped';
interface Context {
  fee: number;
  zone: string;
}

const ACTION = { PAID: 'membership.paid', WAIVED: 'membership.waive', PENDING: 'membership.undo' } as const;
const BULK_TX = { maxWait: 10_000, timeout: 30_000 } as const;

/** A day written YYYY-MM-DD is noon UTC of that day (shown as a date only); absent means now. A day after today in the zone is refused. */
export function paidAtOf(day: string | undefined, now: Date = new Date(), zone?: string): { at: Date; explicit: boolean } {
  if (!day) return { at: now, explicit: false };
  if (day > membershipDayOf(now, zone)) {
    throw new UnprocessableEntityException({ code: 'VALIDATION_FAILED', message: 'Ngày đóng không được ở tương lai', fields: { paidAt: 'future' } });
  }
  return { at: new Date(`${day}T12:00:00Z`), explicit: true };
}

const playerMissing = () => new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });
const playerMerged = () => new ConflictException({ code: 'PLAYER_MERGED', message: 'Hồ sơ này đã được gộp vào hồ sơ khác' });
const decided = (message: string) => new ConflictException({ code: 'MEMBERSHIP_DECIDED', message });

/**
 * Admin writes of annual membership. Every write holds the Player row lock (the same first lock a merge or a visitor's code request
 * takes), so two admins, a bulk and a visitor never interleave on one (player, year). A repeat of the same status answers 200 with no audit row;
 * a decided row (PAID or WAIVED) only leaves through "Hoàn tác", so no payment fact is overwritten by a switch.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
  ) {}

  private async context(): Promise<Context> {
    const [fee, zone] = await this.settings.getMany([membershipSettings.membershipFeeVnd, tournamentSettings.defaultTimezone]);
    return { fee, zone };
  }

  async mark(adminId: string, target: Target, input: ChangeInput): Promise<{ data: AdminMembershipRow; changed: boolean }> {
    const ctx = await this.context();
    const change = this.resolve(input, ctx);
    return this.prisma.$transaction(async (tx) => {
      const [player] = await this.lockPlayers(tx, [target.playerId]);
      const existing = await tx.membership.findUnique({ where: { playerId_year: target } });
      const { entry, row, outcome } = await this.apply(tx, adminId, target, change, ctx, existing);
      if (outcome === 'skipped') throw decided('Hồ sơ này đã được ghi nhận khác; bấm "Hoàn tác" trước');
      if (entry) await this.audit.record(entry, tx);
      return { data: toMembershipRow(player!, target.year, row, ctx.fee), changed: outcome === 'changed' };
    });
  }

  /** Removes the code of a PENDING row; no code (or no row) answers 200 with no audit. The visitor can then ask for a new code. */
  async cancelCode(adminId: string, target: Target): Promise<{ data: AdminMembershipRow }> {
    const ctx = await this.context();
    return this.prisma.$transaction(async (tx) => {
      const [player] = await this.lockPlayers(tx, [target.playerId]);
      const existing = await tx.membership.findUnique({ where: { playerId_year: target } });
      if (!existing?.paymentCode) return { data: toMembershipRow(player!, target.year, existing, ctx.fee) };
      if (existing.status !== 'PENDING') throw decided('Hồ sơ này đã được ghi nhận; bấm "Hoàn tác" trước');
      const row = await tx.membership.update({ where: { id: existing.id }, data: { paymentCode: null } });
      await this.audit.record(
        {
          action: 'membership.codeCancel',
          entity: 'Membership',
          entityId: row.id,
          before: { playerId: row.playerId, year: row.year, ...membershipSnapshot(existing) },
          after: { playerId: row.playerId, year: row.year, ...membershipSnapshot(row) },
          reason: `Hủy mã ${existing.paymentCode} (${existing.amountVnd} đ)`,
        },
        tx,
      );
      return { data: toMembershipRow(player!, target.year, row, ctx.fee) };
    });
  }

  /** All-or-nothing in one transaction (players locked in id order, duplicates counted once); rows decided the other way are skipped and counted. */
  async bulk(adminId: string, year: number, playerIds: string[], input: ChangeInput): Promise<{ data: AdminMembershipBulkResult }> {
    const ids = [...new Set(playerIds)];
    const ctx = await this.context();
    const change = this.resolve(input, ctx);
    return this.prisma.$transaction(async (tx) => {
      await this.lockPlayers(tx, ids);
      const rows = new Map((await tx.membership.findMany({ where: { year, playerId: { in: ids } } })).map((row) => [row.playerId, row]));
      const entries: AuditEntry[] = [];
      const counts: AdminMembershipBulkResult = { changed: 0, unchanged: 0, skipped: 0 };
      for (const playerId of ids) {
        const { entry, outcome } = await this.apply(tx, adminId, { playerId, year }, change, ctx, rows.get(playerId) ?? null);
        counts[outcome === 'changed' ? 'changed' : outcome === 'same' ? 'unchanged' : 'skipped'] += 1;
        if (entry) entries.push(entry);
      }
      await this.audit.recordMany(entries, tx);
      return { data: counts };
    }, BULK_TX);
  }

  private resolve(input: ChangeInput, ctx: Context): Change {
    if (input.status !== 'PAID') return input;
    const { at, explicit } = paidAtOf(input.day, new Date(), ctx.zone);
    return { status: 'PAID', paidAt: at, explicit, note: input.note };
  }

  private async lockPlayers(tx: Tx, ids: string[]) {
    const players = await lockPlayersForUpdate(tx, ids);
    if (players.length !== new Set(ids).size) throw playerMissing();
    if (players.some((player) => player.mergedIntoId)) throw playerMerged();
    return players;
  }

  /** Writes one row when the status really changes. */
  private async apply(tx: Tx, adminId: string, { playerId, year }: Target, change: Change, ctx: Context, existing: Membership | null) {
    const same = existing ? existing.status === change.status : change.status === 'PENDING';
    if (same) {
      // Repeating PAID with another typed day is not a silent no-op: the recorded day only changes through "Hoàn tác".
      if (change.status === 'PAID' && change.explicit && existing?.paidAt && membershipDayOf(existing.paidAt, ctx.zone) !== membershipDayOf(change.paidAt, ctx.zone)) {
        return { entry: null, row: existing, outcome: 'skipped' as Outcome };
      }
      return { entry: null, row: existing, outcome: 'same' as Outcome };
    }
    if (existing && change.status !== 'PENDING' && isMembershipValid(existing.status)) return { entry: null, row: existing, outcome: 'skipped' as Outcome };
    const fields = this.fieldsOf(change, adminId);
    const row = existing
      ? await tx.membership.update({ where: { id: existing.id }, data: fields })
      : await tx.membership.create({ data: { playerId, year, amountVnd: ctx.fee, ...fields } });
    return { entry: this.auditOf(row, existing, change), row, outcome: 'changed' as Outcome };
  }

  private fieldsOf(change: Change, adminId: string) {
    if (change.status === 'PAID') return { status: 'PAID' as const, paidAt: change.paidAt, confirmedById: adminId, note: change.note ?? null };
    if (change.status === 'WAIVED') return { status: 'WAIVED' as const, paidAt: null, confirmedById: adminId, note: change.note };
    return { status: 'PENDING' as const, paidAt: null, confirmedById: null, note: null };
  }

  /** Full before/after snapshots (status, paidAt, note, code, amount): an undo or a mistaken mark can be reconstructed from the log. */
  private auditOf(row: Membership, before: Membership | null, change: Change): AuditEntry {
    const status: MembershipStatusName = change.status;
    return {
      action: ACTION[status],
      entity: 'Membership',
      entityId: row.id,
      before: { playerId: row.playerId, year: row.year, ...membershipSnapshot(before) },
      after: { playerId: row.playerId, year: row.year, ...membershipSnapshot(row) },
      reason: change.status === 'PENDING' ? undefined : change.note,
    };
  }
}
