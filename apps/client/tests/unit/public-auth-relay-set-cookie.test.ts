import { describe, expect, it, vi } from 'vitest';
import { parseSetCookie, relaySetCookies, type CookieWriter } from '../../src/lib/public-auth/relay-set-cookie';

const NAME = '__Secure-kamito-public.session_token';
const session = `${NAME}=abc.def%2Bghi%3D; Max-Age=2592000; Domain=example.test; Path=/; HttpOnly; Secure; SameSite=Lax`;
const writer = () => ({ set: vi.fn(), delete: vi.fn() }) satisfies CookieWriter;
const response = (...cookies: string[]) => {
  const headers = new Headers();
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { headers });
};

describe('parseSetCookie', () => {
  it('decodes the value and maps attributes', () => {
    expect(parseSetCookie(session)).toEqual({ name: NAME, value: 'abc.def+ghi=', path: '/', httpOnly: true, sameSite: 'lax', maxAge: 2592000, remove: false });
  });

  it('never carries Domain', () => {
    expect(JSON.stringify(parseSetCookie(session))).not.toMatch(/domain/i);
  });

  it('ignores foreign cookies and malformed headers', () => {
    expect(parseSetCookie('better-auth.session_token=x; Path=/')).toBeNull();
    expect(parseSetCookie('kamito-public.session_token=x')).toBeNull();
    expect(parseSetCookie('=x')).toBeNull();
    expect(parseSetCookie('garbage')).toBeNull();
  });

  it('treats Max-Age=0 and a past Expires as removal, and Max-Age beats Expires', () => {
    expect(parseSetCookie(`${NAME}=; Max-Age=0; Path=/`)?.remove).toBe(true);
    expect(parseSetCookie(`${NAME}=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/`)?.remove).toBe(true);
    expect(parseSetCookie(`${NAME}=v; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT`)?.remove).toBe(false);
    expect(parseSetCookie(`${NAME}=v; Expires=Wed, 01 Jan 2200 00:00:00 GMT`, 0)?.expires?.getUTCFullYear()).toBe(2200);
  });
});

describe('relaySetCookies', () => {
  it('sets host-only, Secure public cookies and skips others', () => {
    const store = writer();
    expect(relaySetCookies(response(session, 'better-auth.session_token=x; Path=/'), store)).toBe(1);
    expect(store.set).toHaveBeenCalledExactlyOnceWith({ name: NAME, value: 'abc.def+ghi=', path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: 2592000 });
    expect(store.delete).not.toHaveBeenCalled();
  });

  it('forces HttpOnly, Secure, SameSite=Lax and no Domain whatever upstream sent', () => {
    const store = writer();
    relaySetCookies(response(`${NAME}=v; Max-Age=60; Domain=evil.test; Path=/; SameSite=None`), store);
    expect(store.set).toHaveBeenCalledExactlyOnceWith({ name: NAME, value: 'v', path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60 });
    expect(parseSetCookie(`${NAME}=v; SameSite=Strict`)).toMatchObject({ httpOnly: true, sameSite: 'lax' });
  });

  it('deletes on Max-Age=0', () => {
    const store = writer();
    relaySetCookies(response(`${NAME}=; Max-Age=0; Path=/; HttpOnly; Secure`), store);
    expect(store.delete).toHaveBeenCalledExactlyOnceWith({ name: NAME, path: '/', secure: true, httpOnly: true });
    expect(store.set).not.toHaveBeenCalled();
  });

  it('keeps Expires when no Max-Age is given', () => {
    const store = writer();
    relaySetCookies(response(`${NAME}=v; Expires=Wed, 01 Jan 2200 00:00:00 GMT; Path=/`), store);
    expect(store.set.mock.calls[0]![0].expires).toBeInstanceOf(Date);
  });
});
