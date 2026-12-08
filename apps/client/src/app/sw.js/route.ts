import { getPwaState } from '../../lib/pwa/pwa-config';
import { activeWorkerSource, retireWorkerSource } from '../../lib/pwa/service-worker-script';

// The switch can change at any time; the worker source must follow it on every request.
export const dynamic = 'force-dynamic';

const WORKER_HEADERS = {
  'Content-Type': 'text/javascript; charset=utf-8',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'",
  'X-Content-Type-Options': 'nosniff',
};

export async function GET() {
  const pwa = await getPwaState();
  // 503 keeps the installed worker: browsers ignore a failed update check.
  if (pwa.state === 'unknown') return new Response('Service unavailable', { status: 503, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
  return new Response(pwa.state === 'on' ? activeWorkerSource() : retireWorkerSource(), { headers: WORKER_HEADERS });
}
