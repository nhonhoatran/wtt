import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../docker/admin-entrypoint.sh');

function runEntrypointFiles(extraEnv) {
  const outDir = mkdtempSync(path.join(tmpdir(), 'admin-config-'));
  try {
    const env = { PATH: process.env.PATH, ADMIN_CONFIG_OUTPUT_DIR: outDir, UPLOAD_MAX_IMAGE_BYTES: '5242880', IMPORT_MAX_FILE_BYTES: '5242880', ...extraEnv };
    execFileSync('sh', [script], { env, stdio: 'pipe' });
    return {
      config: JSON.parse(readFileSync(path.join(outDir, 'config.json'), 'utf8')),
      uploadLimit: readFileSync(path.join(outDir, 'upload-limit.conf'), 'utf8'),
      importLimit: readFileSync(path.join(outDir, 'import-limit.conf'), 'utf8'),
    };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

const runEntrypoint = (extraEnv) => runEntrypointFiles(extraEnv).config;

test('config.json contains only allowlisted keys', () => {
  const config = runEntrypoint({
    API_BASE_PATH: '/api/v1',
    ADMIN_PUBLIC_URL: 'https://admin.example.test',
    PUBLIC_SITE_URL: 'https://example.test',
    AUTH_SECRET: 'must-not-leak',
    DATABASE_URL: 'postgresql://u:p@h/db',
    S3_SECRET_ACCESS_KEY: 'must-not-leak',
  });
  assert.deepEqual(Object.keys(config).sort(), ['ADMIN_PUBLIC_URL', 'API_BASE_PATH', 'PUBLIC_SITE_URL']);
  assert.equal(config.ADMIN_PUBLIC_URL, 'https://admin.example.test');
  assert.ok(!JSON.stringify(config).includes('must-not-leak'));
});

test('values are JSON-escaped and missing keys become empty strings', () => {
  const config = runEntrypoint({ API_BASE_PATH: 'a"b\\c' });
  assert.equal(config.API_BASE_PATH, 'a"b\\c');
  assert.equal(config.PUBLIC_SITE_URL, '');
});

test('nginx upload limit follows UPLOAD_MAX_IMAGE_BYTES', () => {
  assert.equal(runEntrypointFiles({ UPLOAD_MAX_IMAGE_BYTES: '20971520' }).uploadLimit, 'client_max_body_size 20971520;\n');
});

test('a missing or non-numeric UPLOAD_MAX_IMAGE_BYTES stops the container instead of writing config', () => {
  assert.throws(() => runEntrypointFiles({ UPLOAD_MAX_IMAGE_BYTES: '5m; evil' }));
  assert.throws(() => runEntrypointFiles({ UPLOAD_MAX_IMAGE_BYTES: '' }));
});

test('nginx import limit follows IMPORT_MAX_FILE_BYTES and rejects bad values', () => {
  assert.equal(runEntrypointFiles({ IMPORT_MAX_FILE_BYTES: '10485760' }).importLimit, 'client_max_body_size 10485760;\n');
  assert.throws(() => runEntrypointFiles({ IMPORT_MAX_FILE_BYTES: '5m; evil' }));
  assert.throws(() => runEntrypointFiles({ IMPORT_MAX_FILE_BYTES: '' }));
});

test('the error tracking DSN is written under ERROR_TRACKING_DSN only when ERROR_TRACKING_BROWSER_DSN is set', () => {
  assert.ok(!('ERROR_TRACKING_DSN' in runEntrypoint({})));
  assert.ok(!('ERROR_TRACKING_DSN' in runEntrypoint({ ERROR_TRACKING_BROWSER_DSN: '' })));
  const config = runEntrypoint({ ERROR_TRACKING_BROWSER_DSN: 'https://key@o1.ingest.example.test/42', ERROR_TRACKING_DSN: 'must-not-leak' });
  assert.equal(config.ERROR_TRACKING_DSN, 'https://key@o1.ingest.example.test/42');
  assert.ok(!JSON.stringify(config).includes('must-not-leak'));
});

test('the environment name is written only next to the DSN', () => {
  assert.ok(!('APP_ENV' in runEntrypoint({ APP_ENV: 'staging' })));
  const config = runEntrypoint({ ERROR_TRACKING_BROWSER_DSN: 'https://key@o1.ingest.example.test/42', APP_ENV: 'staging' });
  assert.equal(config.APP_ENV, 'staging');
});

test('a line break in a value stays valid JSON (CR dropped, LF kept as an escaped newline)', () => {
  assert.equal(runEntrypoint({ API_BASE_PATH: 'a\nb\r\nc' }).API_BASE_PATH, 'a\nb\nc');
});
