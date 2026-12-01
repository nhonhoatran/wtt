export const dynamic = 'force-dynamic';

/** Also the reachability probe of the auto-refreshing pages: it must never be cached on the way. */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
