import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicEventDetail, PublicMatchCard } from '@kamito/shared';
import { EventLiveMatches } from '../../src/components/events/event-live-matches';
import { NowAndNextMatches } from '../../src/components/matches/now-and-next-matches';
import { HomeTodayMatches } from '../../src/components/home/home-today-matches';
import { getDictionary } from '../../src/i18n/get-dictionary';

const p = (slug: string, name: string) => ({ slug, name, nameEn: null, club: null });
const side = (...players: ReturnType<typeof p>[]) => ({ seed: null, quota: null, players });
const card = (matchNo: number, status: PublicMatchCard['status']) => ({
  matchNo, status, resultType: null, winnerSide: null, games1: status === 'LIVE' ? 1 : null, games2: status === 'LIVE' ? 0 : null,
  scheduledAt: '2026-12-05T02:00:00.000Z', table: null, side1: side(p('p-a', 'An')), side2: side(p('p-b', 'Bình')),
  side1Source: null, side2Source: null, games: [], voided: false,
  subEvent: { code: 'MS', name: 'Đơn nam', nameEn: 'Men singles' }, drawKind: 'MAIN', round: { code: 'SF', number: 2 }, groupCode: null,
}) as unknown as PublicMatchCard;
const event = { slug: 'giai-a', timezone: 'Asia/Ho_Chi_Minh' } as unknown as PublicEventDetail;
const matches = [card(7, 'LIVE'), card(8, 'SCHEDULED')];

describe('now-and-next sections keep their markup', () => {
  for (const locale of ['vi', 'en'] as const) {
    const t = getDictionary(locale);
    it(`home section (${locale}) renders the container, grid, heading and link`, () => {
      const html = renderToStaticMarkup(createElement(HomeTodayMatches, { event, matches, locale, t }));
      expect(html).toContain('aria-labelledby="home-matches"');
      expect(html).toContain('class="container"');
      expect(html).toContain(`id="home-matches"`);
      expect(html).toContain(`href="/${locale}/events/giai-a/matches"`);
      expect(html).toContain(t.home.matchesNow);
      expect(html).toContain(t.home.allMatches);
      expect(html).toMatchSnapshot();
    });
    it(`event overview section (${locale}) has no container and no grid class`, () => {
      const html = renderToStaticMarkup(createElement(EventLiveMatches, { event, matches, locale, t }));
      expect(html).toContain('aria-labelledby="event-live-matches"');
      expect(html).not.toContain('class="container"');
      expect(html).toContain(t.event.overview.allMatches);
      expect(html).toMatchSnapshot();
    });
  }

  it('the shared component renders what each wrapper renders for the same copy and classes', () => {
    const t = getDictionary('vi');
    const link = (label: string) => ({ href: '/vi/events/giai-a/matches', label });
    const base = { event, matches, locale: 'vi' as const, t };
    const eventHtml = renderToStaticMarkup(createElement(NowAndNextMatches, { ...base, headingId: 'event-live-matches', title: t.event.overview.liveMatches, link: link(t.event.overview.allMatches) }));
    expect(eventHtml).toBe(renderToStaticMarkup(createElement(EventLiveMatches, base)));
    const homeHtml = renderToStaticMarkup(createElement(HomeTodayMatches, base));
    expect(homeHtml).toContain('class="container"');
    expect(homeHtml).toContain('_matchGrid_');
    expect(eventHtml).not.toContain('_matchGrid_');
  });
});
