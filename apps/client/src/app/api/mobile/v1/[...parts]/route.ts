import { mobileReadRoute } from '../../../../../lib/mobile-read-route';
import { clientIp, rateLimitRetryAfter } from '../../../../../lib/public-rate-limit';
import { livePollRetryAfter } from '../../../../../lib/live-poll-rate-limit';

export const dynamic = 'force-dynamic';
const HEADERS = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Retry-After',
  'X-Content-Type-Options': 'nosniff',
};
interface Context {
  params: Promise<{ parts: string[] }>;
}

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const reader = mobileReadRoute((await params).parts, new URL(request.url).searchParams);
  if (!reader) return Response.json({ error: 'not_found' }, { status: 404, headers: HEADERS });
  try {
    const ip = clientIp(request.headers);
    const retry = reader.live ? livePollRetryAfter(ip) : await rateLimitRetryAfter(ip, reader.searching);
    if (retry !== null)
      return Response.json(
        { error: 'too_many_requests' },
        {
          status: 429,
          headers: { ...HEADERS, 'Retry-After': String(retry) },
        },
      );
    const data = await reader.load();
    if (data === null) return Response.json({ error: 'not_found' }, { status: 404, headers: HEADERS });
    return Response.json({ data }, { headers: HEADERS });
  } catch {
    return Response.json(
      { error: 'unavailable' },
      { status: 503, headers: { ...HEADERS, 'Retry-After': '3' } },
    );
  }
}
