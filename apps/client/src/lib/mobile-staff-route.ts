import { clientIp } from './public-rate-limit';
import { serverEnv } from './server-env';

const HEADERS = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-kamito-background',
  'Access-Control-Expose-Headers': 'Retry-After',
  'X-Content-Type-Options': 'nosniff',
};
const fail = (status: number, code: string) =>
  Response.json({ error: { code } }, { status, headers: HEADERS });
const id = /^[a-zA-Z0-9_-]{1,100}$/;
const signedToken = /^Bearer [A-Za-z0-9_%+/.=-]{20,2048}$/;

/** Only the native auth and umpire surface; never the admin API or an arbitrary upstream. */
export function staffPath(method: string, parts: string[], query: URLSearchParams): string | null {
  if (parts.some((value) => !id.test(value)) || parts.length > 4) return null;
  const path = parts.join('/');
  const exact = (allowed: string) => method === allowed && query.size === 0;
  if (path === 'auth/sign-in' || path === 'auth/change-password' || path === 'auth/sign-out')
    return exact('POST') ? path : null;
  if (path === 'auth/me') return exact('GET') ? path : null;
  if (path === 'umpire/matches' && method === 'GET') {
    const keys = new Set<string>();
    for (const [key, value] of query) {
      if (keys.has(key)) return null;
      keys.add(key);
      if (key === 'q' ? value.length > 100
        : key === 'status' ? !['OPEN', 'SCHEDULED', 'LIVE', 'OFFICIAL'].includes(value)
          : key === 'eventId' ? !id.test(value)
            : ['page', 'pageSize'].includes(key) ? !/^[1-9]\d{0,3}$/.test(value) : true) return null;
    }
    return path + (query.size ? `?${query}` : '');
  }
  if (parts[0] !== 'umpire' || parts[1] !== 'matches' || !parts[2] || query.size) return null;
  if (parts.length === 3) return exact('GET') ? path : null;
  if (parts[3] === 'live') return exact('GET') ? path : null;
  if (parts[3] === 'finish' && (exact('POST') || exact('DELETE'))) return path;
  return ['start', 'points', 'save-progress', 'confirm'].includes(parts[3]!) && exact('POST') ? path : null;
}

async function boundedBody(request: Request): Promise<string | undefined> {
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32_768) {
        await reader.cancel();
        throw new Error('body_too_large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) return undefined;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const body = new TextDecoder().decode(bytes);
  JSON.parse(body);
  return body;
}

export async function mobileStaffRequest(request: Request, parts: string[]): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  const path = staffPath(request.method, parts, new URL(request.url).searchParams);
  if (!path) return fail(404, 'NOT_FOUND');
  // Native clients never use ambient browser credentials, even on the website origin.
  if (request.headers.has('cookie')) return fail(401, 'BEARER_REQUIRED');
  const authorization = request.headers.get('authorization');
  const login = path === 'auth/sign-in';
  if ((!login && (!authorization || !signedToken.test(authorization))) || (login && authorization))
    return fail(401, 'BEARER_REQUIRED');
  let body: string | undefined;
  try { body = await boundedBody(request); }
  catch (error) { return fail(error instanceof Error && error.message === 'body_too_large' ? 413 : 400, 'INVALID_BODY'); }
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (body && mediaType !== 'application/json')
    return fail(415, 'JSON_REQUIRED');
  try {
    const headers: Record<string, string> = { Accept: 'application/json', 'x-forwarded-for': clientIp(request.headers) };
    if (authorization) headers.Authorization = authorization;
    if (body) headers['Content-Type'] = 'application/json';
    if (request.method === 'GET' && request.headers.get('x-kamito-background') === '1')
      headers['x-kamito-background'] = '1';
    const upstream = await fetch(`${serverEnv.apiInternalUrl()}/api/v1/mobile/${path}`, {
      method: request.method, body, headers, cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]),
    });
    if (upstream.status >= 500) return fail(503, 'UNAVAILABLE');
    const value: unknown = await upstream.json();
    const retry = upstream.headers.get('retry-after');
    return Response.json(value, {
      status: upstream.status,
      headers: { ...HEADERS, ...(retry && /^\d{1,5}$/.test(retry) ? { 'Retry-After': retry } : {}) },
    });
  } catch { return fail(503, 'UNAVAILABLE'); }
}
