import { createHash } from 'node:crypto';
import type { ImportJob } from '@kamito/db';
import { PLAYER_IMPORT_COLUMNS, playerSettings, todayInTimezone, tournamentSettings, type PlayerImportRawRow } from '@kamito/shared';
import { readSetting } from '../read-setting.js';
import { committableWhere } from './commit-batch.js';
import { effectiveImportLimits, type ImportDeps } from './import-deps.js';
import { failImportJob, stripPlayerIdentityMarkers } from './import-job-state.js';
import { ImportFailure } from './import-row-types.js';
import { refreshPublicAfterPlayerImport } from './import-revalidate-tags.js';
import { commitPlayerBatch, type PlayerBatchSettings } from './player-commit-batch.js';
import type { WriteResult } from './player-commit-write.js';
import { readSheetRows } from './xlsx-row-reader.js';
import { assertSafeXlsx } from './xlsx-zip-guard.js';

const BATCH_SIZE = 200;
const TX_TIMEOUT_MS = 120_000;

/** Verifies the stored file still hashes to the validated one and returns it. */
async function loadVerifiedFile(deps: ImportDeps, job: Pick<ImportJob, 'fileKey' | 'fileSha256' | 'fileDeletedAt'>): Promise<Buffer> {
  if (job.fileDeletedAt || !(await deps.storage.stat(job.fileKey))) throw new ImportFailure('File import đã bị xóa do quá hạn lưu, hãy tải lên lại');
  const bytes = await deps.storage.get(job.fileKey);
  if (createHash('sha256').update(bytes).digest('hex') !== job.fileSha256) throw new ImportFailure('File đã thay đổi sau khi kiểm tra');
  return bytes;
}

/** Applies every VALID row of a player-only import in batches; safe to run again after a crash (COMMITTED rows are skipped). */
export async function commitPlayerImport(deps: ImportDeps, job: ImportJob): Promise<'done' | 'failed'> {
  const jobId = job.id;
  try {
    const bytes = await loadVerifiedFile(deps, job);
    const limits = await effectiveImportLimits(deps);
    assertSafeXlsx(bytes, limits.maxUnzippedBytes);
    // Plaintext cells are re-read here, in worker memory only; ImportRow.data never held them.
    const raw = new Map<number, PlayerImportRawRow>((await readSheetRows(bytes, PLAYER_IMPORT_COLUMNS, limits.maxRows, limits.maxUnzippedBytes)).map((row) => [row.rowNo, row.cells]));
    const [prefix, digits, countryCode, timezone] = await Promise.all([
      readSetting(deps.prisma, playerSettings.codePrefix),
      readSetting(deps.prisma, playerSettings.codeDigits),
      readSetting(deps.prisma, playerSettings.defaultCountryCode),
      readSetting(deps.prisma, tournamentSettings.defaultTimezone),
    ]);
    const now = (deps.now ?? (() => new Date()))();
    const settings: PlayerBatchSettings = { jobId, now, keys: deps.identityKeys ?? null, actorId: job.createdById, codeFormat: { prefix, digits }, countryCode, todayDate: todayInTimezone(timezone, now) };

    const written: WriteResult[] = [];
    let lastRowNo = 0;
    for (let batchNo = 1; ; batchNo += 1) {
      const rows = await deps.prisma.importRow.findMany({ where: { ...committableWhere(jobId, false), rowNo: { gt: lastRowNo } }, orderBy: { rowNo: 'asc' }, take: deps.commitBatchSize ?? BATCH_SIZE });
      if (!rows.length) break;
      lastRowNo = rows[rows.length - 1]!.rowNo;
      const result = await deps.prisma.$transaction((tx) => commitPlayerBatch(tx, rows, raw, settings), { timeout: TX_TIMEOUT_MS, maxWait: TX_TIMEOUT_MS });
      written.push(...result.written);
      await deps.onBatchCommitted?.(batchNo);
    }
    await finishPlayerImport(deps, jobId, job.createdById);
    await refreshPublicAfterPlayerImport(deps, jobId, written);
    return 'done';
  } catch (error) {
    if (error instanceof ImportFailure) {
      await failImportJob(deps, jobId, error.message, ['COMMITTING']);
      return 'failed';
    }
    throw error;
  }
}

async function finishPlayerImport(deps: ImportDeps, jobId: string, actorId: string): Promise<void> {
  const counts = await deps.prisma.importRow.groupBy({ by: ['status'], where: { importJobId: jobId }, _count: true });
  const countOf = (status: string) => counts.find((item) => item.status === status)?._count ?? 0;
  const committed = await deps.prisma.importRow.findMany({ where: { importJobId: jobId, status: 'COMMITTED' }, select: { createdEntityIds: true } });
  const createdPlayers = committed.filter((row) => (row.createdEntityIds as { created?: boolean } | null)?.created).length;
  await deps.prisma.$transaction([
    deps.prisma.importJob.update({
      where: { id: jobId },
      data: { status: 'DONE', committedRows: countOf('COMMITTED'), validRows: countOf('VALID'), errorRows: countOf('ERROR'), needsConfirmRows: countOf('NEEDS_CONFIRM'), failureReason: null, finishedAt: (deps.now ?? (() => new Date()))() },
    }),
    stripPlayerIdentityMarkers(deps.prisma, jobId),
    deps.prisma.auditLog.create({
      data: { actorType: 'USER', actorId, action: 'import.commit', entity: 'ImportJob', entityId: jobId, after: { kind: 'PLAYERS', committedRows: countOf('COMMITTED'), errorRows: countOf('ERROR'), createdPlayers, updatedPlayers: countOf('COMMITTED') - createdPlayers } },
    }),
  ]);
}
