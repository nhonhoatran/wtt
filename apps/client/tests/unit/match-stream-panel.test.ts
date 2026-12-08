import { describe, expect, it } from 'vitest';
import type { PublicMatchStream } from '@kamito/shared';
import { streamActionLabel, streamAsVideo } from '../../src/components/matches/match-stream-model';
import en from '../../src/i18n/en.json';
import vi from '../../src/i18n/vi.json';

const youtube: PublicMatchStream = { url: 'https://www.youtube.com/watch?v=Abcdef_1234', label: 'Kênh VTTF', embed: { provider: 'youtube', embedId: 'Abcdef_1234' } };
const tiktok: PublicMatchStream = { url: 'https://www.tiktok.com/@vttf/live', label: null, embed: null };

describe('streamActionLabel', () => {
  it('invites to watch live until the match is finished', () => {
    expect(streamActionLabel('LIVE', vi.match.stream)).toBe('Xem trực tiếp');
    expect(streamActionLabel('SCHEDULED', vi.match.stream)).toBe('Xem trực tiếp');
    expect(streamActionLabel('SCHEDULED', en.match.stream)).toBe('Watch live');
    expect(streamActionLabel('OFFICIAL', vi.match.stream)).toBe('Xem video trận đấu');
    expect(streamActionLabel('OFFICIAL', en.match.stream)).toBe('Watch match video');
    expect(streamActionLabel('LIVE', en.match.stream)).toBe('Watch live');
  });
});

describe('streamAsVideo', () => {
  it('feeds the click-to-load facade for YouTube and Facebook embeds', () => {
    expect(streamAsVideo(youtube, 'A – B')).toMatchObject({ provider: 'youtube', embedId: 'Abcdef_1234', url: youtube.url, title: 'A – B', thumbnailUrl: null });
  });

  it('never builds a player for link-only hosts', () => {
    expect(streamAsVideo(tiktok, 'A – B')).toBeNull();
  });
});
