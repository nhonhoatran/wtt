import { expect, it } from 'vitest';
import { safeRegisterNext } from '../../src/lib/public-account/safe-next-path';

it('accepts only the same-locale register path', () => {
  expect(safeRegisterNext('vi', '/vi/account/register/giai-mua-xuan-2026')).toBe('/vi/account/register/giai-mua-xuan-2026');
  expect(safeRegisterNext('en', '/en/account/register/open-1')).toBe('/en/account/register/open-1');
});

it.each([
  ['//evil.example', 'vi'],
  ['https://evil.example/vi/account/register/x', 'vi'],
  ['/en/account/register/x', 'vi'],
  ['/vi/account/register/../../evil', 'vi'],
  ['/vi/account/register/%2F%2Fevil', 'vi'],
  ['/vi/account/register/x/extra', 'vi'],
  ['/vi/account/register/', 'vi'],
  ['/vi/account/register/UPPER', 'vi'],
  ['/vi/account', 'vi'],
  ['/vi/account/register/x?next=//evil', 'vi'],
  ['\\\\evil', 'vi'],
  ['', 'vi'],
  ['/vi/account/register/x', 'fr'],
])('rejects %s for locale %s', (value, locale) => {
  expect(safeRegisterNext(locale, value)).toBeNull();
});

it('rejects missing values and over-long slugs', () => {
  expect(safeRegisterNext('vi', null)).toBeNull();
  expect(safeRegisterNext('vi', undefined)).toBeNull();
  expect(safeRegisterNext('vi', `/vi/account/register/${'a'.repeat(121)}`)).toBeNull();
});
