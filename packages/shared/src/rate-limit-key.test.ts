import { describe, expect, it } from 'vitest';
import { rateLimitKey } from './rate-limit-key.js';

describe('rateLimitKey', () => {
  it('leaves IPv4 unchanged', () => {
    expect(rateLimitKey('192.0.2.1')).toBe('192.0.2.1');
  });

  it('groups addresses of one IPv6 /64 into one bucket and separates other /64s', () => {
    const key = rateLimitKey('2001:db8:0:1::1');
    expect(rateLimitKey('2001:0DB8:0000:0001:0:0:0:2')).toBe(key);
    expect(rateLimitKey('2001:db8:0:1:ffff:abcd:4321:1234')).toBe(key);
    expect(rateLimitKey('2001:db8:0:2::1')).not.toBe(key);
    expect(rateLimitKey('fe80::1%eth0')).toBe(rateLimitKey('fe80::2%1'));
  });

  it('maps IPv4-mapped IPv6 to the IPv4 key and rejects non-IPs', () => {
    expect(rateLimitKey('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(rateLimitKey('not-an-ip')).toBe('unknown');
  });
});
