import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { LivePointScoreView } from '../../src/components/matches/live-point-score';
import { LIVE_POLL_SECONDS, needsPageRefresh, nextPollDelayMs, parseLiveScore, shouldPoll, showsCurrentGame } from '../../src/components/matches/live-point-score-model';
import { LIVE_POLL_MAX_PER_WINDOW, LIVE_POLL_WINDOW_MS, livePollRetryAfter, resetLivePollRateLimit } from '../../src/lib/live-poll-rate-limit';
import { LIVE_SCORE_TTL_SECONDS, revalidateSeconds } from '../../src/lib/cache-policy';

const labels = { gameLabel: 'Ván {n}', updating: 'Đang cập nhật…', umpireScoring: 'Tỷ số trực tiếp từng điểm', scoreTo: '{a} đến {b}' };
const score = (over = {}) => ({ matchNo: 7, status: 'LIVE', mode: 'POINT', games1: 1, games2: 0, games: [{ number: 1, score1: 11, score2: 4 }], current: { gameNo: 2, score1: 6, score2: 3 }, seq: 12, updatedAt: '2026-12-07T03:00:00.000Z', ...over }) as never;

describe('LivePointScoreView', () => {
  it('renders the current game big, in a polite live region', () => {
    const html = renderToStaticMarkup(LivePointScoreView({ score: score(), labels }));
    expect(html).toContain('Ván 2');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-atomic="true"');
    expect(html).toContain('6 đến 3');
    expect(html).toContain('aria-hidden="true">–</span>');
    expect(html).not.toContain('Đang cập nhật');
  });

  it('says it is updating while the poll fails, without moving the layout line', () => {
    expect(renderToStaticMarkup(LivePointScoreView({ score: score(), labels, updating: true }))).toContain('Đang cập nhật…');
  });

  it('renders nothing for GAME mode, finished matches or a match without a game in play', () => {
    for (const over of [{ mode: 'GAME', current: null }, { status: 'OFFICIAL', current: null }, { current: null }]) {
      expect(renderToStaticMarkup(LivePointScoreView({ score: score(over), labels }))).toBe('');
    }
  });
});

describe('stop rule and parsing', () => {
  it('polls only a LIVE match on a visible tab', () => {
    expect(shouldPoll('LIVE', false)).toBe(true);
    expect(shouldPoll('LIVE', true)).toBe(false);
    for (const status of ['SCHEDULED', 'OFFICIAL', undefined]) expect(shouldPoll(status, false)).toBe(false);
  });

  it('shows a game only for LIVE + POINT with a current game', () => {
    expect(showsCurrentGame(score())).toBe(true);
    expect(showsCurrentGame(score({ mode: 'GAME' }))).toBe(false);
    expect(showsCurrentGame(null)).toBe(false);
  });

  it('accepts the route body and rejects anything malformed', () => {
    expect(parseLiveScore({ data: score() })?.current?.score1).toBe(6);
    expect(parseLiveScore({ data: score({ current: undefined }) })?.current).toBeNull();
    for (const bad of [null, {}, { data: null }, { data: { status: 'LIVE' } }, { data: score({ mode: 'X' }) }, { data: score({ current: { gameNo: 'a' } }) }]) expect(parseLiveScore(bad)).toBeNull();
  });

  it('asks for a page refresh when a game ended or the status changed', () => {
    expect(needsPageRefresh(score(), score({ seq: 13 }))).toBe(false);
    expect(needsPageRefresh(score(), score({ games: [] }))).toBe(true);
    expect(needsPageRefresh(score(), score({ status: 'OFFICIAL' }))).toBe(true);
  });

  it('spreads the 3 s period by 20 %, backs off on failures and respects Retry-After', () => {
    expect(LIVE_POLL_SECONDS).toBe(3);
    expect(nextPollDelayMs(0, null, () => 0.5)).toBe(3000);
    expect(nextPollDelayMs(0, null, () => 0)).toBe(2400);
    expect(nextPollDelayMs(2, null, () => 0.5)).toBe(12_000);
    expect(nextPollDelayMs(0, 30, () => 0.5)).toBe(30_000);
  });
});

describe('server side', () => {
  it('reads the live score through a 2 s policy', () => {
    expect(LIVE_SCORE_TTL_SECONDS).toBe(2);
    expect(revalidateSeconds('live')).toBe(2);
  });

  describe('poll budget', () => {
    beforeEach(() => resetLivePollRateLimit());

    it('lets a normal viewer through and refuses a flood with a Retry-After', () => {
      for (let i = 0; i < LIVE_POLL_MAX_PER_WINDOW; i += 1) expect(livePollRetryAfter('203.0.113.9', 1000)).toBeNull();
      const wait = livePollRetryAfter('203.0.113.9', 1000);
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(LIVE_POLL_WINDOW_MS / 1000);
      expect(livePollRetryAfter('203.0.113.10', 1000)).toBeNull();
    });

    it('starts a new window after the old one ends', () => {
      for (let i = 0; i <= LIVE_POLL_MAX_PER_WINDOW; i += 1) livePollRetryAfter('203.0.113.9', 1000);
      expect(livePollRetryAfter('203.0.113.9', 1000 + LIVE_POLL_WINDOW_MS + 1)).toBeNull();
    });
  });
});
