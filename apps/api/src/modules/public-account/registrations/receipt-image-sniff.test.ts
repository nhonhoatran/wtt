import { describe, expect, it } from 'vitest';
import { receiptMimeMatches, sniffReceiptMime } from './receipt-image-sniff.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const riff = (kind: string) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from(`${kind}VP8 `)]);

describe('sniffReceiptMime', () => {
  it('recognises the three receipt types', () => {
    expect(sniffReceiptMime(jpeg)).toBe('image/jpeg');
    expect(sniffReceiptMime(png)).toBe('image/png');
    expect(sniffReceiptMime(riff('WEBP'))).toBe('image/webp');
  });

  it('rejects HTML, SVG, RIFF without WEBP and short input', () => {
    expect(sniffReceiptMime(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffReceiptMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffReceiptMime(riff('WAVE'))).toBeNull();
    expect(sniffReceiptMime(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffReceiptMime(Buffer.alloc(0))).toBeNull();
  });

  it('matches only when the declared type equals the sniffed one', () => {
    expect(receiptMimeMatches(png, 'image/png')).toBe(true);
    expect(receiptMimeMatches(png, 'image/jpeg')).toBe(false);
    expect(receiptMimeMatches(Buffer.from('GIF89a'), 'image/png')).toBe(false);
  });
});
