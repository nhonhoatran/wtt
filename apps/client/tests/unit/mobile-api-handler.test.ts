import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/mobile-read-route', () => ({ mobileReadRoute: vi.fn() }));
vi.mock('../../src/lib/public-rate-limit', () => ({
  clientIp: () => '127.0.0.1',
  rateLimitRetryAfter: vi.fn(),
}));
vi.mock('../../src/lib/live-poll-rate-limit', () => ({ livePollRetryAfter: vi.fn() }));
import { mobileReadRoute } from '../../src/lib/mobile-read-route';
import { rateLimitRetryAfter } from '../../src/lib/public-rate-limit';
import { livePollRetryAfter } from '../../src/lib/live-poll-rate-limit';
import { GET } from '../../src/app/api/mobile/v1/[...parts]/route';

const read = vi.fn();
const call = () =>
  GET(new Request('https://vttf.test/api/mobile/v1/events'), {
    params: Promise.resolve({ parts: ['events'] }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  read.mockResolvedValue({ items: [] });
  vi.mocked(mobileReadRoute).mockReturnValue({ load: read, live: false, searching: false });
  vi.mocked(rateLimitRetryAfter).mockResolvedValue(null);
  vi.mocked(livePollRetryAfter).mockReturnValue(null);
});
describe('mobile public API handler', () => {
  it('returns public data without browser caching or credentials', async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { items: [] } });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(response.headers.get('Set-Cookie')).toBeNull();
  });
  it('rejects unknown routes without any upstream read', async () => {
    vi.mocked(mobileReadRoute).mockReturnValue(null);
    expect((await call()).status).toBe(404);
    expect(read).not.toHaveBeenCalled();
  });
  it('removes unpublished content with a 404', async () => {
    read.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
  });
  it('enforces the shared page budget before loading', async () => {
    vi.mocked(rateLimitRetryAfter).mockResolvedValue(12);
    const response = await call();
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('12');
    expect(read).not.toHaveBeenCalled();
  });
  it('enforces the dedicated live budget instead of charging pages', async () => {
    vi.mocked(mobileReadRoute).mockReturnValue({ load: read, live: true, searching: false });
    vi.mocked(livePollRetryAfter).mockReturnValue(4);
    expect((await call()).status).toBe(429);
    expect(rateLimitRetryAfter).not.toHaveBeenCalled();
  });
  it('returns a retryable failure without exposing an upstream exception', async () => {
    read.mockRejectedValue(new Error('internal secret'));
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
  });
});
