import type { PrismaClient } from '@kamito/db';
import { importSettings, effectiveLimit, BYTES_PER_MEGABYTE } from '@kamito/shared';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import type { IdentityKeys } from '@kamito/shared/player-identity-crypto';
import { readSetting } from '../read-setting.js';

export interface ImportEnvCeilings {
  IMPORT_MAX_FILE_BYTES: number;
  IMPORT_MAX_UNZIPPED_BYTES: number;
  IMPORT_MAX_ROWS: number;
}

export interface ImportDeps {
  prisma: PrismaClient;
  storage: ObjectStorage;
  env: ImportEnvCeilings;
  now?: () => Date;
  /** National-ID keys; null/absent = CCCD cells are refused (feature inert). */
  identityKeys?: IdentityKeys | null;
  /** Rows per commit transaction; the plan fixes 200. */
  commitBatchSize?: number;
  /** Queues public cache tags for refresh after a successful commit; absent in tests that do not need it. */
  enqueueRevalidate?: (tags: string[]) => Promise<void>;
  logger?: { warn: (fields: object, message: string) => void };
  /** Called after each committed batch (1-based); lets tests interrupt a commit between batches. */
  onBatchCommitted?: (batchNo: number) => void | Promise<void>;
}

export async function effectiveImportLimits(deps: ImportDeps) {
  const [megabytes, rows] = await Promise.all([
    readSetting(deps.prisma, importSettings.maxFileMegabytes),
    readSetting(deps.prisma, importSettings.maxRows),
  ]);
  return {
    maxFileBytes: effectiveLimit(megabytes, deps.env.IMPORT_MAX_FILE_BYTES, BYTES_PER_MEGABYTE),
    maxRows: effectiveLimit(rows, deps.env.IMPORT_MAX_ROWS),
    maxUnzippedBytes: deps.env.IMPORT_MAX_UNZIPPED_BYTES,
  };
}
