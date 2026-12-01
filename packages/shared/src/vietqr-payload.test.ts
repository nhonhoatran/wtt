import { describe, expect, it } from 'vitest';
import { buildVietQrPayload, crc16CcittFalse, VIETQR_POINT_OF_INITIATION } from './vietqr-payload.js';

const golden = { bin: '970436', accountNumber: '0011001234567', amountVnd: 150000, content: 'KMT7F3K9Q' };
const goldenPayload = '00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA530370454061500005802VN62130809KMT7F3K9Q6304C68F';

/** Minimal TLV walker: verifies every declared length against the real value length. */
function walk(text: string): { tag: string; length: number; value: string }[] {
  const out: { tag: string; length: number; value: string }[] = [];
  for (let i = 0; i < text.length; ) {
    const tag = text.slice(i, i + 2);
    const length = Number(text.slice(i + 2, i + 4));
    const value = text.slice(i + 4, i + 4 + length);
    expect(value).toHaveLength(length);
    out.push({ tag, length, value });
    i += 4 + length;
  }
  return out;
}

describe('crc16CcittFalse', () => {
  it('refuses non-ASCII text instead of hashing the low byte', () => {
    expect(() => crc16CcittFalse('\u0110')).toThrow(RangeError);
    expect(() => crc16CcittFalse('abc\u0080')).toThrow(RangeError);
    expect(crc16CcittFalse('\u007f')).toMatch(/^[0-9A-F]{4}$/);
  });

  it('matches the standard check value', () => {
    expect(crc16CcittFalse('123456789')).toBe('29B1');
  });
});

describe('buildVietQrPayload', () => {
  it('reproduces the golden vector', () => {
    expect(buildVietQrPayload(golden)).toBe(goldenPayload);
    expect(VIETQR_POINT_OF_INITIATION).toBe('12');
  });

  it('ends with a CRC that covers everything before it', () => {
    const payload = buildVietQrPayload(golden);
    expect(payload.slice(-8, -4)).toBe('6304');
    expect(crc16CcittFalse(payload.slice(0, -4))).toBe(payload.slice(-4));
  });

  it('keeps every TLV length consistent when lengths reach two digits (>= 10)', () => {
    const payload = buildVietQrPayload({ ...golden, content: 'KMT7F3K9Q ABCDEFGHIJ' });
    const top = walk(payload.slice(0, -8));
    const merchant38 = top.find((item) => item.tag === '38')!;
    expect(merchant38.length).toBeGreaterThanOrEqual(10);
    const merchant = walk(merchant38.value);
    expect(merchant.map((item) => item.tag)).toEqual(['00', '01', '02']);
    expect(walk(merchant[1]!.value).map((item) => item.value)).toEqual(['970436', '0011001234567']);
    expect(walk(top.find((item) => item.tag === '62')!.value)).toEqual([{ tag: '08', length: 20, value: 'KMT7F3K9Q ABCDEFGHIJ' }]);
  });

  it.each([
    ['short bin', { bin: '97043' }],
    ['non digit bin', { bin: '97043A' }],
    ['empty account', { accountNumber: '' }],
    ['account with space', { accountNumber: '12 34' }],
    ['account too long', { accountNumber: '1'.repeat(20) }],
    ['zero amount', { amountVnd: 0 }],
    ['fractional amount', { amountVnd: 1.5 }],
    ['negative amount', { amountVnd: -5 }],
    ['empty content', { content: '' }],
    ['content with diacritics', { content: 'Đóng tiền' }],
    ['content too long', { content: 'A'.repeat(26) }],
  ])('rejects %s with RangeError', (_label, override) => {
    expect(() => buildVietQrPayload({ ...golden, ...override })).toThrow(RangeError);
  });
});
