// The count column of the "Nội dung thi đấu" tab names teams only when the event has a TEAM sub-event. Real hub route; mocked HTTP.
import { test } from 'node:test';
import { expect, useHarness } from './request-foundation-support.mjs';

const harness = useHarness();
const EVENT = { id: 'e1', name: 'Giải QA', slug: 'giai-qa', lifecycle: 'ONGOING', publishStatus: 'DRAFT', isCancelled: false, eventType: { id: 'et', name: 'Giải', colorHex: null, tier: { colorHex: '#123456' } }, venue: null, bannerMedia: null, _count: { subEvents: 2 }, timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-11-30', endDate: '2026-12-01' };
const subEvent = (id, code, kind) => ({
  id, code, name: null, format: 'KNOCKOUT', hasQualifying: false, hasThirdPlaceMatch: false, maxEntries: null, entryFeeVnd: 0, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null,
  teamFormat: kind === 'TEAM' ? 'FIVE_SINGLES' : null, discipline: { id: `d-${id}`, code, name: code, competitorKind: kind, genderRule: 'MEN' }, category: null,
  matchFormat: { id: 'mf', name: 'BO5', bestOf: 5, pointsPerGame: 11, winBy: 2 }, groupScoringRule: null, rankingList: null,
});

async function openTab(kinds) {
  const page = await harness.browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', (route) => {
    const endpoint = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return route.fulfill({ json: { data: { id: 'a', name: 'QA', email: 'qa@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } } } });
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: EVENT } });
    if (endpoint === '/admin/events/e1/progress') return route.fulfill({ json: { data: { subEvents: 2, entries: { confirmed: 0, subEventsReady: 0 }, draws: { subEventsDone: 0, subEventsStarted: 0, total: 0 }, matches: { total: 0, scheduled: 0, official: 0 } } } });
    if (endpoint === '/admin/events/e1/sub-events') return route.fulfill({ json: { data: kinds.map((kind, index) => subEvent(`s${index}`, `X${index}`, kind)) } });
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}/events/e1/sub-events`);
  return { page, errors };
}

for (const [label, kinds, title] of [
  ['without a TEAM sub-event', ['SINGLES', 'DOUBLES'], 'Số VĐV/cặp'],
  ['with a TEAM sub-event', ['SINGLES', 'TEAM'], 'Số VĐV/cặp/đội'],
]) {
  test(`the count column reads "${title}" ${label}`, { timeout: 90_000 }, async () => {
    const { page, errors } = await openTab(kinds);
    try {
      await expect(page.getByRole('columnheader', { name: title, exact: true })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: title === 'Số VĐV/cặp' ? 'Số VĐV/cặp/đội' : 'Số VĐV/cặp', exact: true })).toHaveCount(0);
      if (errors.length) throw new Error(errors.join('; '));
    } finally {
      await page.close();
    }
  });
}
