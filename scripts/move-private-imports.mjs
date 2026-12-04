#!/usr/bin/env node
// Moves uploaded import workbooks (private/imports/) from the main bucket to S3_INCOMING_BUCKET. See "Chuyển file import sang bucket riêng"
// in docs/deployment-guide.md. Default is a dry run; --apply copies and verifies; --remove-source also deletes the old key after verification.
// Needs the shared package built (pnpm turbo run build --filter=./packages/*) and the same S3_* variables as the API.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const builtShared = (file) => pathToFileURL(path.resolve(import.meta.dirname, '../packages/shared', 'dist', file)).href;
const shared = await import(builtShared('object-storage/index.js'));
const { IMPORT_FILE_PREFIX } = await import(builtShared('media/index.js'));
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function fail(message) {
  console.error(`move-private-imports: ${message}`);
  process.exit(1);
}

const flags = new Set(process.argv.slice(2));
const known = new Set(['--apply', '--remove-source', '--rollback']);
for (const flag of flags) if (!known.has(flag)) fail(`unknown flag ${flag} (use --apply, --remove-source, --rollback)`);
if (flags.has('--remove-source') && !flags.has('--apply')) fail('--remove-source needs --apply');

const env = process.env;
if (env.STORAGE_DRIVER !== 's3') fail('only for STORAGE_DRIVER=s3 (the local driver has a single directory, nothing to move)');
for (const name of ['S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_BUCKET', 'S3_INCOMING_BUCKET']) if (!env[name]) fail(`${name} is required`);
if (env.S3_INCOMING_BUCKET === env.S3_BUCKET) fail('S3_INCOMING_BUCKET must differ from S3_BUCKET');

const base = {
  endpoint: env.S3_ENDPOINT, region: env.S3_REGION, accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  bucket: env.S3_BUCKET, incomingBucket: env.S3_INCOMING_BUCKET, forcePathStyle: env.S3_FORCE_PATH_STYLE !== 'false',
};
const mainBucket = new shared.S3ObjectStorage({ ...base, importsPrivate: false });
const privateBucket = new shared.S3ObjectStorage({ ...base, importsPrivate: true });
const rollback = flags.has('--rollback');

/** Anonymous HEAD: 401/403/404 means not public; anything 2xx means anyone can read the object. */
async function verifyPrivate(key) {
  const endpoint = new URL(base.endpoint);
  const url = base.forcePathStyle
    ? `${base.endpoint.replace(/\/$/, '')}/${env.S3_INCOMING_BUCKET}/${key}`
    : `${endpoint.protocol}//${env.S3_INCOMING_BUCKET}.${endpoint.host}/${key}`;
  const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
  if (response.ok) throw new Error(`destination answers ${response.status} to an anonymous read: the bucket is not private`);
}

try {
  const result = await shared.moveObjects({
    source: rollback ? privateBucket : mainBucket,
    destination: rollback ? mainBucket : privateBucket,
    prefix: IMPORT_FILE_PREFIX,
    contentType: XLSX,
    apply: flags.has('--apply'),
    removeSource: flags.has('--remove-source'),
    // Rolling back into the main bucket is not a privacy check.
    verifyPrivate: rollback ? undefined : verifyPrivate,
  });
  const mode = flags.has('--apply') ? (flags.has('--remove-source') ? 'move' : 'copy') : 'dry-run';
  console.log(JSON.stringify({ mode, direction: rollback ? 'private -> main' : 'main -> private', ...result, failed: result.failed.length }));
  for (const item of result.failed) console.error(`failed ${item.key}: ${item.reason}`);
  process.exitCode = result.failed.length > 0 ? 2 : 0;
} finally {
  mainBucket.destroy();
  privateBucket.destroy();
}
