import { describe, expect, it } from 'vitest';
import { parseMatchStream } from './match-stream-url.js';

const YT = 'https://www.youtube.com/watch?v=Abcdef_1234';

describe('parseMatchStream', () => {
  it('embeds YouTube watch, live and youtu.be links under the normalized watch URL', () => {
    const expected = { url: 'https://www.youtube.com/watch?v=Abcdef_1234', embed: { provider: 'youtube', embedId: 'Abcdef_1234' } };
    expect(parseMatchStream('https://www.youtube.com/watch?v=Abcdef_1234')).toEqual(expected);
    expect(parseMatchStream('https://www.youtube.com/live/Abcdef_1234?si=xyz')).toEqual(expected);
    expect(parseMatchStream('https://m.youtube.com/live/Abcdef_1234')).toEqual(expected);
    expect(parseMatchStream('https://youtu.be/Abcdef_1234')).toEqual(expected);
  });

  it('accepts a trailing slash on YouTube live links', () => {
    expect(parseMatchStream('https://www.youtube.com/live/Abcdef_1234/')).toMatchObject({ url: YT, embed: { provider: 'youtube' } });
  });

  it('rewrites the Facebook Live permalink to an embeddable watch URL', () => {
    expect(parseMatchStream('https://www.facebook.com/watch/live/?v=123456789012')).toMatchObject({ embed: { provider: 'facebook', embedId: '123456789012' } });
    expect(parseMatchStream('https://www.facebook.com/watch/live?v=123456789012&ref=sh')).toMatchObject({ embed: { provider: 'facebook', embedId: '123456789012' } });
    expect(parseMatchStream('https://www.facebook.com/watch/live/')).toBeNull();
  });

  it('keeps Facebook share links, YouTube channel live links and vm.tiktok.com as links without an embed', () => {
    for (const value of ['https://www.facebook.com/share/v/1AbCdEfGh/', 'https://www.facebook.com/share/r/1AbCdEfGh', 'https://www.youtube.com/@vttf/live', 'https://www.youtube.com/@vttf/live/', 'https://vm.tiktok.com/ZS12345/']) {
      expect(parseMatchStream(value), value).toEqual({ url: value, embed: null });
    }
    expect(parseMatchStream('https://www.youtube.com/@vttf/videos')).toBeNull();
    const vn = parseMatchStream('https://www.youtube.com/@kênhvttf/live');
    expect(vn).toEqual({ url: 'https://www.youtube.com/@k%C3%AAnhvttf/live', embed: null });
    expect(parseMatchStream('https://www.youtube.com/@k%C3%AAnh%2Fx/live')).toBeNull();
    expect(parseMatchStream('https://www.youtube.com/@%E0%A4%A/live')).toBeNull();
    expect(parseMatchStream('https://www.vm.tiktok.com/ZS12345/')).toBeNull();
    expect(parseMatchStream('https://www.vt.tiktok.com/ZS12345/')).toBeNull();
    expect(parseMatchStream('https://www.facebook.com/share/x/1AbCdEfGh/')).toBeNull();
  });

  it('rejects a link whose normalized form exceeds the stored length (non-ASCII is percent-encoded)', () => {
    expect(parseMatchStream(`https://www.tiktok.com/@${'ệ'.repeat(300)}`)).toBeNull();
    expect(parseMatchStream(`https://www.facebook.com/${'ệ'.repeat(300)}/videos/123456789012/`)).toBeNull();
    expect(parseMatchStream(`https://www.tiktok.com/@${'a'.repeat(300)}`)).not.toBeNull();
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
