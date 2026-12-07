import { getLiveScore, isUrlPart } from '../../../../../lib/public-data';
import { livePollRetryAfter } from '../../../../../lib/live-poll-rate-limit';
import { clientIp } from '../../../../../lib/public-rate-limit';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

interface LiveRouteContext {
  params: Promise<{ slug: string; matchNo: string }>;
}

/**
 * The live point score of one match for the public page's poller. The shared 2 s cache lives server side (`getLiveScore`);
 * the browser never caches it. `/api` is outside the proxy's page limiter, so the poll has its own per-IP budget here.
 */
export async function GET(request: Request, { params }: LiveRouteContext): Promise<Response> {
  const { slug, matchNo } = await params;
  if (!isUrlPart(slug) || !/^\d{1,9}$/.test(matchNo)) return Response.json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
  const retryAfter = livePollRetryAfter(clientIp(request.headers));
  if (retryAfter !== null) return Response.json({ error: 'too_many_requests' }, { status: 429, headers: { ...NO_STORE, 'Retry-After': String(retryAfter) } });
  try {
    const data = await getLiveScore(slug, Number(matchNo));
    if (!data) return Response.json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
    return Response.json({ data }, { headers: NO_STORE });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { ...NO_STORE, 'Retry-After': '3' } });
  }
}
