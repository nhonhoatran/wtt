import path from 'node:path';
import { randomUUID } from 'node:crypto';

function localOrigin(raw, fallback) {
  const url = new URL(raw ?? fallback);
  const port = Number(url.port);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Mobile browser checks require loopback HTTP origins with explicit unprivileged ports');
  return url;
}

export function createMobileBrowserRun(root, source) {
  let database, redis;
  try { database = new URL(source.DATABASE_URL); redis = new URL(source.REDIS_URL); }
  catch { throw new Error('Provide the confirmed local PostgreSQL and Redis test targets'); }
  const target = `${database.hostname}:${database.port || '5432'}${database.pathname}`;
  if (!['postgres:', 'postgresql:'].includes(database.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(database.hostname)
    || !/^\/[a-z][a-z0-9_]*_test$/.test(database.pathname) || database.search || database.hash
    || source.MIGRATE_CONFIRM_TARGET !== target || source.APP_ENV !== 'test'
    || source.QUEUE_PREFIX !== 'kamito-tt:test')
    throw new Error('Mobile browser checks require a confirmed local *_test database and test namespace');
  if (!['redis:', 'rediss:'].includes(redis.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(redis.hostname))
    throw new Error('Mobile browser checks require local Redis');
  const site = localOrigin(source.MOBILE_SITE_URL, 'http://localhost:3101');
  const preview = localOrigin(source.MOBILE_PREVIEW_URL, 'http://localhost:8082');
  const apiPort = Number(source.MOBILE_API_PORT ?? '35431');
  const ports = [Number(site.port), Number(preview.port), apiPort];
  if (ports.some((port) => !Number.isInteger(port) || port < 1024 || port > 65535) || new Set(ports).size !== 3)
    throw new Error('Mobile API, site and preview need distinct unprivileged ports');
  const directory = path.join(root, 'test-results', `mobile-browser-${randomUUID()}`);
  const env = { ...source, NODE_ENV: 'test', MOBILE_BROWSER_RUN: '1', MOBILE_API_PORT: String(apiPort),
    MOBILE_SITE_URL: site.origin, MOBILE_PREVIEW_URL: preview.origin,
    API_FETCH_TIMEOUT_MS: source.API_FETCH_TIMEOUT_MS ?? '5000',
    PUBLIC_REVALIDATE_SECONDS: source.PUBLIC_REVALIDATE_SECONDS ?? '60',
    MATCHDAY_REVALIDATE_SECONDS: source.MATCHDAY_REVALIDATE_SECONDS ?? '30' };
  // Metro needs OS/tool paths, not server credentials or the root dotenv configuration.
  const previewEnv = Object.fromEntries(Object.entries(source).filter(([key]) =>
    /^(path|systemroot|windir|comspec|temp|tmp|tmpdir|userprofile|home|localappdata|appdata|lang|lc_.*|term|pathext|number_of_processors|processor_architecture)$/i.test(key)));
  Object.assign(previewEnv, { NODE_ENV: 'development', CI: '1', EXPO_NO_TELEMETRY: '1',
    EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SITE_URL: site.origin });
  return { directory, env, previewEnv, ports, site: site.origin, preview: preview.origin, target };
}
