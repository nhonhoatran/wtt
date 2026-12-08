import { advisoryLock, lockPlayersForUpdate, type ImportRow, type Prisma } from '@kamito/db';
import type { PlayerImportRawRow } from '@kamito/shared';
import { refreshJobCounters } from './commit-batch.js';
import { loadPlayerImportContext } from './player-import-context.js';
import { createPlayer, fillPlayer, type WriteResult, type WriteSettings } from './player-commit-write.js';
import { PlayerRowEvaluator } from './player-row-evaluator.js';

type Tx = Prisma.TransactionClient;

export interface PlayerBatchSettings extends WriteSettings {
  jobId: string;
  now: Date;
}

export interface PlayerBatchResult {
  written: WriteResult[];
}

const DUPLICATE_CCCD = 'CCCD trùng hồ sơ khác';
/** Only a clash on the national-ID hash is reported as a duplicate CCCD; any other unique error is a real failure. */
const isIdentityHashViolation = (error: unknown) => {
  const e = error as { code?: string; message?: string; meta?: unknown } | null;
  return !!e && e.code === 'P2002' && `${JSON.stringify(e.meta ?? {})} ${e.message ?? ''}`.includes('cccdHash');
};

/**
 * Commits one batch of VALID rows of a player import inside the caller's transaction. Rows are re-read from the verified
 * file and re-evaluated against current data under an advisory lock; a row that no longer fits becomes ERROR, the rest go on.
 */
export async function commitPlayerBatch(tx: Tx, batch: ImportRow[], raw: Map<number, PlayerImportRawRow>, settings: PlayerBatchSettings): Promise<PlayerBatchResult> {
  await advisoryLock(tx, 'import-players');
  const rows = await tx.importRow.findMany({ where: { importJobId: settings.jobId, status: 'VALID', rowNo: { in: batch.map((row) => row.rowNo) } }, orderBy: { rowNo: 'asc' } });
  const written: WriteResult[] = [];
  if (!rows.length) return { written };

  const cells = rows.map((row) => raw.get(row.rowNo) ?? {});
  // Profiles created by earlier batches of this job are not match candidates, so commit equals the preview (which never saw them).
  const createdBefore = await tx.importRow.findMany({ where: { importJobId: settings.jobId, status: 'COMMITTED' }, orderBy: { rowNo: 'asc' }, select: { rowNo: true, data: true, createdEntityIds: true } });
  const excludeIds = createdBefore.flatMap((row) => {
    const made = row.createdEntityIds as { playerId?: string; created?: boolean } | null;
    return made?.created && made.playerId ? [made.playerId] : [];
  });
  const context = await loadPlayerImportContext(tx, cells, settings.keys, settings.now, excludeIds);
  // A new person without CCCD created by an earlier batch still counts for the same-person check, so any batch size gives one result.
  const seedNewKeys = new Map<string, number>();
  for (const earlier of createdBefore) {
    const made = earlier.createdEntityIds as { created?: boolean } | null;
    const data = earlier.data as { cccdHash?: string | null; players?: Array<{ newPlayerKey?: string | null }> };
    const key = data.players?.[0]?.newPlayerKey;
    if (made?.created && key && !data.cccdHash && !seedNewKeys.has(key)) seedNewKeys.set(key, earlier.rowNo);
  }
  const evaluator = new PlayerRowEvaluator(context, seedNewKeys);
  const evaluations = rows.map((row) => evaluator.evaluate(row.rowNo, raw.get(row.rowNo) ?? {}, ((row.decisions ?? {}) as Record<string, string>)['1']));
  await lockPlayersForUpdate(tx, evaluations.flatMap((item) => item.plan?.playerId ?? []));

  const audits: Prisma.AuditLogCreateManyInput[] = [];
  for (const [i, row] of rows.entries()) {
    const { row: evaluated, plan } = evaluations[i]!;
    let result: WriteResult | null = null;
    let messages = evaluated.messages;
    if (!plan) {
      if (!messages.length) messages = ['Dòng cần được kiểm tra lại: dữ liệu hệ thống đã thay đổi'];
    } else {
      await tx.$executeRawUnsafe('SAVEPOINT import_player_row');
      try {
        result = plan.playerId ? await fillPlayer(tx, plan, settings) : await createPlayer(tx, plan, settings);
        if (!result) messages = ['Hồ sơ đã được gộp vào hồ sơ khác, hãy kiểm tra lại file'];
      } catch (error) {
        if (!isIdentityHashViolation(error)) throw error;
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT import_player_row');
        messages = [DUPLICATE_CCCD];
      }
    }
    await tx.importRow.update({
      where: { importJobId_rowNo: { importJobId: settings.jobId, rowNo: row.rowNo } },
      data: result
        ? { status: 'COMMITTED', messages: [], createdEntityIds: { playerId: result.playerId, created: result.created } }
        : { status: 'ERROR', messages },
    });
    if (result) {
      written.push(result);
      if (result.created || result.filled.length) {
        audits.push({
          actorType: 'USER',
          actorId: settings.actorId,
          action: result.created ? 'player.create' : 'player.update',
          entity: 'Player',
          entityId: result.playerId,
          after: { source: 'import', importJobId: settings.jobId, filled: result.filled },
        });
      }
    }
  }
  if (audits.length) await tx.auditLog.createMany({ data: audits });
  await refreshJobCounters(tx, settings.jobId);
  return { written };
}
