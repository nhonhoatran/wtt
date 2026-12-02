// Mock server of the payment inbox specs: real /events/:id and /settings routes, Playwright routes stand in for the HTTP server only.
import { expect, useHarness } from './request-foundation-support.mjs';

export { expect, useHarness };
export const TAB = '/events/e1/online-registrations';
const ME = { id: 'admin', name: 'Browser QA', email: 'browser@example.test', role: 'ADMIN', permissions: [], mustChangePassword: false, listDefaultPageSize: 20, siteName: { vi: 'QA', en: 'QA' } };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PROGRESS = { subEvents: 2, entries: { confirmed: 0, subEventsReady: 0 }, draws: { subEventsDone: 0, subEventsStarted: 0, total: 0 }, matches: { total: 0, scheduled: 0, official: 0 } };
export const WINDOW = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-05', closesTime: '17:30', opensAt: '2026-12-01T01:00:00Z', closesAt: '2026-12-05T10:30:00Z' };
const EVENT = { id: 'e1', slug: 'qa', eventTypeId: 'et', name: 'Giải QA', nameEn: null, shortName: null, lifecycle: 'UPCOMING', timezone: 'Asia/Ho_Chi_Minh', startDate: '2026-12-10', endDate: '2026-12-12', publishStatus: 'PUBLISHED', isCancelled: false, isFeatured: false, updatedAt: '2026-11-29T00:00:00Z', registrationWindow: null, eventType: { id: 'et', name: 'Giải QA', colorHex: null, tier: { colorHex: '#1677ff' } }, venue: null, bannerMedia: null, _count: { subEvents: 2 } };
const FEE_ERROR = 'Nhập tài khoản nhận tiền ở Cài đặt → Thanh toán trước khi đặt lệ phí';

const sub = (id, code, fee) => ({ id, code, name: `Nội dung ${code}`, format: 'KNOCKOUT', hasQualifying: false, maxEntries: null, matchFormatId: 'mf', groupScoringRuleId: null, rankingListId: null, entryFeeVnd: fee, discipline: { id: `d-${id}`, code, name: `Nội dung ${code}`, competitorKind: 'SINGLES', genderRule: 'OPEN' }, category: null, matchFormat: { id: 'mf', name: 'BO3', bestOf: 3, pointsPerGame: 21, winBy: 2 }, groupScoringRule: null, rankingList: null });
export const pay = (state, code, extra = {}) => ({ feeVnd: 150000, code, dueAt: new Date(Date.now() + 86_400_000).toISOString(), state, paidAt: state === 'PAID' || state === 'REFUND_NEEDED' ? '2026-11-30T03:00:00Z' : null, paidBy: null, receipt: null, refundedAt: null, refundedBy: null, ...extra });
const LATE = '2026-11-29T00:00:00Z';
export const reg = (id, name, subId, status, payment, flags = []) => ({ id, status, createdAt: '2026-11-28T03:00:00Z', reviewedAt: null, note: null, flags, drawLocked: false, entryId: null, registrant: { id: 'u1', email: 'khach@example.test', name: 'Khách' }, registrantOwns: [], answers: [], subEvent: { id: subId, code: subId === 'sub-1' ? 'MS' : 'WS', name: 'x' }, players: [{ id: `p-${id}`, code: `P${id}`, fullName: name, club: null, gender: 'MALE', birthYear: 1990 }], payment, cancelReason: null });
const paidRows = () => [
  reg('r1', 'An Một', 'sub-1', 'PENDING', pay('AWAITING', 'KMT7F3K9Q')),
  reg('r2', 'Bình Hai', 'sub-1', 'PENDING', pay('AWAITING', 'KMT2B4C6D', { dueAt: LATE, receipt: { uploadedAt: LATE } })),
  reg('r3', 'Cường Ba', 'sub-1', 'PENDING', pay('PAID', 'KMT3C5D7E')),
  reg('r4', 'Dũng Bốn', 'sub-1', 'PENDING', null, [{ code: 'AGE_ABOVE' }]),
  reg('r5', 'Em Năm', 'sub-1', 'REJECTED', pay('REFUND_NEEDED', 'KMT4D6E8F')),
  reg('r6', 'Giang Sáu', 'sub-2', 'PENDING', pay('AWAITING', 'KMT9Z8Y7X')),
  reg('r7', 'Hà Bảy', 'sub-1', 'PENDING', pay('PAID', 'KMT5E7F9G', { dueAt: LATE })),
];
const SETTINGS = [['payment.bank.bin', 'Ngân hàng nhận tiền', { kind: 'choice', options: [{ value: 'NONE', label: 'Chưa chọn' }] }, 'NONE'], ['payment.bank.accountNumber', 'Số tài khoản nhận tiền', { kind: 'text', maxLength: 19, optional: true }, ''], ['payment.bank.accountName', 'Tên chủ tài khoản', { kind: 'text', maxLength: 50, optional: true }, '']]
  .map(([key, label, editor, value]) => ({ key, group: 'payments', label, description: '', editor, defaultValue: value, value, isDefault: true, updatedAt: null }));

/**
 * Options: `free` (no fee, no payment block), `filler` (extra free pending rows, for paging), `extraRows`, `event` (overrides of the event
 * record). `state.rows` is the server side: change it to make the screen stale. `state.lookupDelay` (ms) slows the event-wide code lookup;
 * `state.lookupLost` answers it with an idle-session 401 until the next sign-in; `state.patchFields` (a map) makes the event PATCH answer 422 with those field errors.
 */
export async function open(harness, width, url, { free = false, filler = 0, extraRows = [], event = {} } = {}) {
  const context = await harness.browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const page = await context.newPage();
  const fillers = Array.from({ length: filler }, (_, index) => reg(`f${index}`, `Lọc ${index}`, 'sub-1', 'PENDING', null));
  const state = { errors: [], lists: [], posts: [], patches: [], receipts: [], signIns: 0, postStatus: null, lookupDelay: 0, lookupLost: false, patchFields: null, rows: (free ? [reg('r4', 'Dũng Bốn', 'sub-1', 'PENDING', null)] : paidRows()).concat(fillers, extraRows) };
  page.on('pageerror', (error) => state.errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) state.errors.push(message.text()); });
  await page.route('**/config.json', (route) => route.fulfill({ json: { API_BASE_PATH: '/api/v1' } }));
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    const endpoint = target.pathname.replace('/api/v1', '');
    if (endpoint === '/auth/me') return state.lookupLost ? route.fulfill({ status: 401, json: { error: { code: 'SESSION_IDLE_TIMEOUT', message: 'Session idle' } } }) : route.fulfill({ json: { data: ME } });
    if (endpoint === '/auth/sign-in/email') { state.signIns += 1; state.lookupLost = false; return route.fulfill({ json: {} }); }
    if (endpoint === '/admin/events/e1' && request.method() === 'PATCH') {
      state.patches.push(request.postDataJSON());
      if (state.patchFields) return route.fulfill({ status: 422, json: { error: { code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ', fields: state.patchFields } } });
      return route.fulfill({ json: { data: EVENT } });
    }
    if (endpoint === '/admin/events/e1') return route.fulfill({ json: { data: { ...EVENT, ...event } } });
    if (endpoint === '/admin/events/e1/progress') return route.fulfill({ json: { data: PROGRESS } });
    if (endpoint === '/admin/media/config') return route.fulfill({ json: { data: { allowedTypes: ['image/png'], maxBytes: 1048576 } } });
    if (endpoint === '/admin/events/e1/sub-events') return route.fulfill({ json: { data: [sub('sub-1', 'MS', free ? 0 : 150000), sub('sub-2', 'WS', 0)] } });
    if (endpoint === '/admin/events/e1/sub-events/sub-1' && request.method() === 'PATCH') {
      state.patches.push(request.postDataJSON());
      return route.fulfill({ status: 422, json: { error: { code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ', fields: { entryFeeVnd: FEE_ERROR } } } });
    }
    if (endpoint === '/admin/events/e1/registration-counts') return route.fulfill({ json: { data: [{ subEventId: 'sub-1', pending: 4 }, { subEventId: 'sub-2', pending: 1 }] } });
    if (endpoint === '/admin/settings') return route.fulfill({ json: { data: SETTINGS, groups: [{ key: 'general', label: 'Chung' }, { key: 'payments', label: 'Thanh toán' }] } });
    if (endpoint === '/admin/registrations') {
      state.lists.push(target.searchParams);
      const wide = target.searchParams.has('filter[code]') && !target.searchParams.has('filter[subEventId]');
      if (wide && state.lookupLost) return route.fulfill({ status: 401, json: { error: { code: 'SESSION_IDLE_TIMEOUT', message: 'Session idle' } } });
      if (wide && state.lookupDelay) await new Promise((resolve) => setTimeout(resolve, state.lookupDelay));
      const q = (key) => target.searchParams.get(`filter[${key}]`);
      const all = state.rows.filter((r) => (!q('subEventId') || r.subEvent.id === q('subEventId')) && (!q('status') || r.status === q('status')) && (!q('payment') || r.payment?.state === q('payment')) && (!q('code') || r.payment?.code === q('code')));
      const size = Number(target.searchParams.get('pageSize') ?? 20);
      const from = (Number(target.searchParams.get('page') ?? 1) - 1) * size;
      return route.fulfill({ json: { data: all.slice(from, from + size), total: all.length } });
    }
    const post = endpoint.match(/^\/admin\/registrations\/(r\d)\/(payment\/(confirm|unconfirm|refunded)|approve|reject)$/);
    if (post && request.method() === 'POST') {
      const found = state.rows.find((r) => r.id === post[1]);
      state.posts.push({ id: post[1], action: post[2], body: request.postDataJSON() });
      if (state.postStatus) return route.fulfill({ status: state.postStatus, json: { error: { code: 'REGISTRATION_NOT_PENDING', message: 'Yêu cầu đăng ký không còn ở trạng thái chờ duyệt' } } });
      if (post[2] === 'approve' && found.payment && found.payment.state !== 'PAID') return route.fulfill({ status: 409, json: { error: { code: 'PAYMENT_NOT_CONFIRMED', message: 'Chưa xác nhận đã nhận lệ phí' } } });
      const next = { confirm: 'PAID', unconfirm: 'AWAITING', refunded: 'REFUNDED' }[post[3]];
      if (next) found.payment = { ...found.payment, state: next, paidAt: next === 'PAID' ? '2026-12-01T00:00:00Z' : null };
      return route.fulfill({ json: { data: { id: found.id, state: found.payment?.state } } });
    }
    if (/^\/admin\/registrations\/r\d\/receipt$/.test(endpoint)) { state.receipts.push(endpoint); return route.fulfill({ contentType: 'image/png', body: PNG }); }
    return route.fulfill({ json: { data: [], total: 0 } });
  });
  await page.goto(`${harness.origin}${url}`);
  return { page, context, state };
}

export const dialog = (page, text) => page.getByRole('dialog').filter({ hasText: text });
export const row = (page, name) => page.getByRole('row', { name: new RegExp(name) });
