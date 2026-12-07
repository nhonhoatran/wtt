import { describe, expect, it } from 'vitest';
import { parseMatchStream } from './match-stream-url.js';

describe('parseMatchStream', () => {
  it('embeds YouTube watch, live and youtu.be links under the normalized watch URL', () => {
    const expected = { url: 'https://www.youtube.com/watch?v=Abcdef_1234', embed: { provider: 'youtube', embedId: 'Abcdef_1234' } };
    expect(parseMatchStream('https://www.youtube.com/watch?v=Abcdef_1234')).toEqual(expected);
    expect(parseMatchStream('https://www.youtube.com/live/Abcdef_1234?si=xyz')).toEqual(expected);
    expect(parseMatchStream('https://m.youtube.com/live/Abcdef_1234')).toEqual(expected);
    expect(parseMatchStream('https://youtu.be/Abcdef_1234')).toEqual(expected);
  });

  it('embeds a Facebook video', () => {
    expect(parseMatchStream('https://www.facebook.com/watch?v=123456789012')).toMatchObject({ embed: { provider: 'facebook', embedId: '123456789012' } });
  });

  it('keeps TikTok as a link without an embed', () => {
    expect(parseMatchStream('https://www.tiktok.com/@vttf/live')).toEqual({ url: 'https://www.tiktok.com/@vttf/live', embed: null });
    expect(parseMatchStream('https://vt.tiktok.com/ZS12345/')).toEqual({ url: 'https://vt.tiktok.com/ZS12345/', embed: null });
  });

  it('rejects other schemes, hosts, userinfo, ports and look-alike hosts', () => {
    const bad = [
      'http://www.youtube.com/watch?v=Abcdef_1234',
      'javascript:alert(1)',
      'https://example.com/live',
      'https://user:pw@www.tiktok.com/@a/live',
      'https://www.tiktok.com:8443/@a/live',
      'https://tiktok.com.evil.test/@a',
      'https://evil.test/https://www.tiktok.com/',
      'https://www.youtube.com/live/short',
      'https://www.tiktok.com/@a b',
      '',
    ];
    for (const value of bad) expect(parseMatchStream(value), value).toBeNull();
  });

  it('turns an embed host off when it leaves the configured allow-list (live link no longer embeds)', () => {
    expect(parseMatchStream('https://youtu.be/Abcdef_1234', 'facebook.com')).toBeNull();
  });
});
