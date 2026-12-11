import { describe, expect, it } from 'vitest';
import { mobileBearerCookie, mobileTokenFromCookies } from './mobile-session.js';

const name = '__Secure-better-auth.session_token';
const signed = 'validsessiontoken1234567890.abcdefghijklmnopqrstu+/XYZ=';

describe('mobile signed bearer transport', () => {
  it('canonicalises the signed value from the auth cookie', () => {
    const encoded = encodeURIComponent(signed);
    expect(mobileBearerCookie(`Bearer ${encoded}`, name)).toBe(`${name}=${encoded}`);
    expect(mobileTokenFromCookies([`${name}=${encoded}; Path=/; HttpOnly; Secure`], name)).toBe(encoded);
  });

  it.each([undefined, '', 'Basic a', 'Bearer rawunsignedsessiontoken1234', 'Bearer x.y', 'Bearer bad%ZZ.signature1234567890123',
    `Bearer ${signed}; other=token`, `Bearer ${signed}\r\nCookie: bad=value`, `Bearer ${encodeURIComponent(signed + ';x=y')}`])(
    'rejects missing, raw or cookie-injecting transport', (header) => expect(() => mobileBearerCookie(header, name)).toThrow(),
  );

  it('never uses another cookie or an expired session cookie as a token', () => {
    expect(() => mobileTokenFromCookies(['other=secret'], name)).toThrow();
    expect(() => mobileTokenFromCookies([`${name}=; Max-Age=0`], name)).toThrow();
  });
});
