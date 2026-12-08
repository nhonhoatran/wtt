import { Prisma, type ImportStatus, type PrismaClient } from '@kamito/db';
import type { ImportDeps } from './import-deps.js';

export const GENERIC_FAILURE = 'Lỗi xử lý file, hãy thử lại hoặc liên hệ quản trị viên';

/**
 * Data minimisation: once a player import is over, its rows no longer need the CCCD hash and last 4 digits.
 * A failed job is re-read from the stored file when retried, so nothing is lost. Entry imports are untouched.
 */
export const stripPlayerIdentityMarkers = (prisma: Pick<PrismaClient, '$executeRaw'>, jobId: string) =>
  prisma.$executeRaw(Prisma.sql`UPDATE "ImportRow" AS r SET "data" = r."data" - 'cccdHash' - 'cccdLast4' FROM "ImportJob" AS j WHERE r."importJobId" = j."id" AND j."id" = ${jobId} AND j."kind" = 'PLAYERS'`);

/** Marks the job FAILED unless it already reached a final state. */
export async function failImportJob(deps: ImportDeps, jobId: string, reason: string, from: ImportStatus[] = ['VALIDATING', 'COMMITTING', 'UPLOADED']): Promise<boolean> {
  const now = (deps.now ?? (() => new Date()))();
  return deps.prisma.$transaction(async (tx) => {
    const result = await tx.importJob.updateMany({
      where: { id: jobId, status: { in: from } },
      data: { status: 'FAILED', failureReason: reason, finishedAt: now },
    });
    if (result.count > 0) await stripPlayerIdentityMarkers(tx, jobId);
    return result.count > 0;
  });
}
