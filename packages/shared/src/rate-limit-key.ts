import { isIP } from 'node:net';

/**
 * One subscriber gets a whole IPv6 /64, so it counts as one visitor rather than 2^64 of them. IPv4 is kept as is.
 * Node-only (node:net): exported as the `@kamito/shared/rate-limit-key` subpath, never through the browser-safe barrel.
 */
export function rateLimitKey(ip: string): string {
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return 'unknown';
  // URL canonicalization handles embedded IPv4, compressed groups and leading zeroes alike.
  // Node accepts interface scopes (fe80::1%eth0); they identify an interface, not a different visitor.
  const address = ip.split('%')[0]!;
  const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const [head = '', tail] = normalized.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  if (groups.slice(0, 5).every((g) => g === '0') && groups[5] === 'ffff') {
    const high = parseInt(groups[6]!, 16);
    const low = parseInt(groups[7]!, 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}
