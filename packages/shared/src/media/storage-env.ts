import { z } from 'zod';
import { requiredString } from '../env-validation.js';

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

/** Shared by API and worker so both resolve the same storage. S3_* is only required for the s3 driver. */
export const storageEnvShape = {
  STORAGE_DRIVER: z.enum(['local', 's3']).default('s3'),
  UPLOAD_LOCAL_DIR: requiredString.default('apps/api/uploads'),
  S3_ENDPOINT: requiredString.optional(),
  S3_REGION: requiredString.optional(),
  S3_ACCESS_KEY_ID: requiredString.optional(),
  S3_SECRET_ACCESS_KEY: requiredString.optional(),
  S3_BUCKET: requiredString.optional(),
  S3_INCOMING_BUCKET: requiredString.optional(),
  /** Keep uploaded import workbooks (private/imports/) in S3_INCOMING_BUCKET. Turn on only after the drain/move runbook has moved the existing objects. */
  S3_IMPORTS_PRIVATE: booleanString.default(false),
  S3_FORCE_PATH_STYLE: booleanString.default(true),
};

export type StorageEnv = z.infer<z.ZodObject<typeof storageEnvShape>>;

/** Receipts need a non-public home: the local driver, or a private S3 bucket that is not the main (public-read) one. Otherwise uploads are refused (fail closed). */
export function hasPrivateStorage(env: Pick<StorageEnv, 'STORAGE_DRIVER' | 'S3_INCOMING_BUCKET' | 'S3_BUCKET'>): boolean {
  return env.STORAGE_DRIVER === 'local' || (!!env.S3_INCOMING_BUCKET && env.S3_INCOMING_BUCKET !== env.S3_BUCKET);
}

const S3_REQUIRED = ['S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_BUCKET'] as const;

export function refineStorageEnv(env: StorageEnv, ctx: z.RefinementCtx): void {
  if (env.STORAGE_DRIVER !== 's3') return;
  if (env.S3_IMPORTS_PRIVATE && (!env.S3_INCOMING_BUCKET || env.S3_INCOMING_BUCKET === env.S3_BUCKET)) {
    ctx.addIssue({ code: 'custom', path: ['S3_IMPORTS_PRIVATE'], message: 'needs S3_INCOMING_BUCKET set to a private bucket different from S3_BUCKET' });
  }
  for (const name of S3_REQUIRED) {
    if (!env[name]) ctx.addIssue({ code: 'custom', path: [name], message: 'missing (required when STORAGE_DRIVER=s3)' });
  }
}
