import { hasPrivateStorage } from '@kamito/shared/media';

export class ReceiptStorageSetupError extends Error {
  constructor() {
    super(
      'Receipt e2e setup error: private receipt storage is not configured, so the upload form is never shown and the specs would wait for the 90 s test timeout. '
      + 'Set STORAGE_DRIVER=local (recommended for the gate; files go under UPLOAD_LOCAL_DIR) or STORAGE_DRIVER=s3 with S3_INCOMING_BUCKET set to a private bucket different from S3_BUCKET, '
      + 'then restart the API and worker.',
    );
    this.name = 'ReceiptStorageSetupError';
  }
}

/** Throws at once, before any browser work, when the API would refuse receipt uploads (the same rule the API applies). */
export function assertReceiptStorageConfigured(env: Record<string, string | undefined> = process.env): void {
  const ok = hasPrivateStorage({
    // The API's env schema defaults an unset driver to s3.
    STORAGE_DRIVER: env.STORAGE_DRIVER === 'local' ? 'local' : 's3',
    S3_BUCKET: env.S3_BUCKET || undefined,
    S3_INCOMING_BUCKET: env.S3_INCOMING_BUCKET || undefined,
  });
  if (!ok) throw new ReceiptStorageSetupError();
}
