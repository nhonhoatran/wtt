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
// Same strictness as the API's env schema: only the words true and false.
function envBoolean(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw !== 'true' && raw !== 'false') fail(`${name} must be true or false`);
  return raw === 'true';
}
const known = new Set(['--apply', '--remove-source', '--rollback']);
for (const flag of flags) if (!known.has(flag)) fail(`unknown flag ${flag} (use --apply, --remove-source, --rollback)`);
if (flags.has('--remove-source') && !flags.has('--apply')) fail('--remove-source needs --apply');

const env = process.env;
if (env.STORAGE_DRIVER !== 's3') fail('only for STORAGE_DRIVER=s3 (the local driver has a single directory, nothing to move)');
for (const name of ['S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_BUCKET', 'S3_INCOMING_BUCKET']) if (!env[name]) fail(`${name} is required`);
if (env.S3_INCOMING_BUCKET === env.S3_BUCKET) fail('S3_INCOMING_BUCKET must differ from S3_BUCKET');

const base = {
  endpoint: env.S3_ENDPOINT, region: env.S3_REGION, accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  bucket: env.S3_BUCKET, incomingBucket: env.S3_INCOMING_BUCKET, forcePathStyle: envBoolean('S3_FORCE_PATH_STYLE', true),
};
const mainBucket = new shared.S3ObjectStorage({ ...base, importsPrivate: false });
const privateBucket = new shared.S3ObjectStorage({ ...base, importsPrivate: true });
const rollback = flags.has('--rollback');
const importsPrivate = envBoolean('S3_IMPORTS_PRIVATE', false);
// Deleting the old copies is only safe once the running API and worker read from where the files are now.
if (flags.has('--remove-source') && !rollback && !importsPrivate) fail('--remove-source needs S3_IMPORTS_PRIVATE=true (set it, restart api and worker, then remove the old copies)');
if (flags.has('--remove-source') && rollback && importsPrivate) fail('--rollback --remove-source needs S3_IMPORTS_PRIVATE=false (set it, restart api and worker, then remove the private copies)');

/**
 * Anonymous HEAD of an object that was just verified to exist: only 401/403 proves the bucket refuses anonymous reads. A 404 means the
 * check URL is wrong (addressing style, custom domain), so it aborts like any other answer. Public access through a CDN or custom domain is not visible here.
 */
async function verifyPrivate(key) {
  const endpoint = new URL(base.endpoint);
  const url = base.forcePathStyle
    ? `${base.endpoint.replace(/\/$/, '')}/${env.S3_INCOMING_BUCKET}/${key}`
    : `${endpoint.protocol}//${env.S3_INCOMING_BUCKET}.${endpoint.host}/${key}`;
  const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
  if (response.status !== 401 && response.status !== 403) throw new Error(`anonymous read of the destination answered ${response.status}, expected 401 or 403: the bucket may be public or the check URL is wrong`);
}

try {
  if (flags.has('--remove-source')) await shared.assertStoresAreDistinct(privateBucket, mainBucket, IMPORT_FILE_PREFIX);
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
