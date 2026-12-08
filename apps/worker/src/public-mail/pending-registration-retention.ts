import type { PrismaClient } from '@kamito/db';
import { dataRetentionSettings, type PendingPurgeMode } from '@kamito/shared';
import type { Logger } from 'pino';
import { readSettings } from '../read-setting.js';

export const PENDING_RETENTION_BATCH = 200;
const SAMPLE_MAX = 50;
const DAY_MS = 86_400_000;
export const CLAIM_RETENTION_NOTE = 'Hồ sơ không được duyệt trong thời hạn lưu trữ nên đã được đóng.';

type RetentionPrisma = Pick<PrismaClient, 'registration' | 'playerClaim' | 'auditLog' | 'appSetting' | '$transaction'>;

export interface PendingRetentionResult {
  mode: PendingPurgeMode;
  registrations: { eligible: number; closed: number };
  claims: { eligible: number; closed: number };
  /** Dry run only: the first ids that would be closed. */
  sampleIds: string[];
}

const empty = (mode: PendingPurgeMode): PendingRetentionResult => ({ mode, registrations: { eligible: 0, closed: 0 }, claims: { eligible: 0, closed: 0 }, sampleIds: [] });

/**
 * Closes (never deletes) rows nobody decided: a PENDING registration whose event ended more than `days` ago, and a PENDING NEW_PROFILE
 * claim older than `days`. Closing is the only way to erase gender and birth date (SQL CHECKs allow NULL there only outside PENDING):
 * registration to CANCELLED (no cancel reason, so it reads as a plain "Đã hủy"), claim to REJECTED. Silent: `notifiedAt` is set so no
 * mail goes out. Rows with a fee (paid, receipt, or a receipt already cleared by its own retention) are never touched. Mode `off` reads the settings and stops; `dry-run` only counts.
 * Each UPDATE repeats the full predicate (compare-and-set against a concurrent decision) and is audited as SYSTEM in the same
 * transaction. Bounded per run. Logs ids and counts only; audits hold the status, never gender, birth date or answers.
 */
export async function purgeStalePending(prisma: RetentionPrisma, logger: Pick<Logger, 'info'>, now: Date = new Date(), only?: { registrationIds?: readonly string[]; claimIds?: readonly string[] }): Promise<PendingRetentionResult> {
  const [mode, days] = await readSettings(prisma, [dataRetentionSettings.pendingPurgeMode, dataRetentionSettings.pendingPurgeDays] as const);
  if (mode === 'off') return empty(mode);

  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const registrationWhere = {
    status: 'PENDING' as const,
    // Free registrations only: payment retention clears receipt columns 30 days after the event, so a fee row without a receipt
    // may once have had one. Rows with a money trail are left for the organizer to decide or refund.
    feeVnd: 0,
    paidAt: null,
    receiptUploadedAt: null,
    subEvent: { event: { endDate: { lt: new Date(today.getTime() - days * DAY_MS) } } },
  };
  const claimWhere = { kind: 'NEW_PROFILE' as const, status: 'PENDING' as const, createdAt: { lt: new Date(now.getTime() - days * DAY_MS) } };
  // `only` is for tests that share a database with other suites; the job itself never passes it.
  const regScope = only?.registrationIds ? { ...registrationWhere, id: { in: [...only.registrationIds] } } : registrationWhere;
  const claimScope = only?.claimIds ? { ...claimWhere, id: { in: [...only.claimIds] } } : claimWhere;
  const take = mode === 'dry-run' ? SAMPLE_MAX : PENDING_RETENTION_BATCH;
  const [registrations, claims] = await Promise.all([
    prisma.registration.findMany({ where: regScope, orderBy: { createdAt: 'asc' }, take, select: { id: true } }),
    prisma.playerClaim.findMany({ where: claimScope, orderBy: { createdAt: 'asc' }, take, select: { id: true } }),
  ]);
  const result = empty(mode);
  result.registrations.eligible = registrations.length;
  result.claims.eligible = claims.length;

  if (mode === 'dry-run') {
    // The owner reads these numbers before switching on: count the whole backlog, not the sample.
    [result.registrations.eligible, result.claims.eligible] = await Promise.all([prisma.registration.count({ where: regScope }), prisma.playerClaim.count({ where: claimScope })]);
    result.sampleIds = [...registrations, ...claims].slice(0, SAMPLE_MAX).map(({ id }) => id);
    logger.info(result, 'pending retention dry run');
    return result;
  }

  const audit = (entity: string, action: string, ids: string[], after: object) => ({
    data: ids.map((id) => ({ actorType: 'SYSTEM' as const, actorId: 'system', action, entity, entityId: id, before: { status: 'PENDING' }, after })),
  });
  if (registrations.length > 0) {
    result.registrations.closed = await prisma.$transaction(async (tx) => {
      const rows = await tx.registration.updateManyAndReturn({
        where: { ...regScope, id: { in: registrations.map(({ id }) => id) } },
        data: { status: 'CANCELLED', cancelReason: null, cancelledAt: now, notifiedAt: now, partnerGender: null, partnerBirthDate: null },
        select: { id: true },
      });
      if (rows.length > 0) await tx.auditLog.createMany(audit('Registration', 'registration.retentionClose', rows.map(({ id }) => id), { status: 'CANCELLED' }));
      return rows.length;
    });
  }
  if (claims.length > 0) {
    result.claims.closed = await prisma.$transaction(async (tx) => {
      const rows = await tx.playerClaim.updateManyAndReturn({
        where: { ...claimScope, id: { in: claims.map(({ id }) => id) } },
        data: { status: 'REJECTED', reviewedAt: now, notifiedAt: now, decisionNote: CLAIM_RETENTION_NOTE, proposedGender: null, proposedBirthDate: null },
        select: { id: true },
      });
      if (rows.length > 0) await tx.auditLog.createMany(audit('PlayerClaim', 'playerClaim.retentionClose', rows.map(({ id }) => id), { status: 'REJECTED' }));
      return rows.length;
    });
  }
  if (result.registrations.closed + result.claims.closed > 0) logger.info(result, 'pending retention applied');
  return result;
}
