// Mock of the partner review of the approve modal. The payment inbox harness serves the page; these routes answer the partner rows.
export { TAB, dialog, expect, open, row, useHarness } from './registration-payment-inbox-support.mjs';

export const MIXED = { fullName: 'Trần Văn Mới', gender: 'MALE', birthDate: '2008-03-09', club: 'CLB Mới' };
export const CANDIDATE = { id: 'pl1', code: 'P0001', fullName: 'Trần Văn Mới', publicDisplayName: null, club: 'CLB Cũ', gender: 'MALE', birthYear: 2008, isPublicProfile: false, linkedToAccount: false, match: 'NAME_YEAR' };
export const DUYET = { name: 'Duyệt', exact: true };
export const CREATE = { name: 'Tạo hồ sơ & duyệt', exact: true };
export const INELIGIBLE = { status: 422, json: { error: { code: 'ENTRY_INELIGIBLE', message: 'Không đủ điều kiện', issues: [{ code: 'AGE_ABOVE', message: 'Quá tuổi quy định của nội dung', overridable: true }] } } };

export const partnerRow = (id, name, candidates, extra = {}) => ({
  id, status: 'PENDING', createdAt: '2026-11-28T03:00:00Z', reviewedAt: null, note: null, flags: [{ code: 'PROPOSED_PARTNER' }], drawLocked: false, entryId: null, answers: [], payment: null, cancelReason: null,
  registrant: { id: 'u1', email: 'khach@example.test', name: 'Khách' }, registrantOwns: [], subEvent: { id: 'sub-1', code: 'MS', name: 'x' },
  players: [{ id: `p-${id}`, code: `P${id}`, fullName: name, club: null, gender: 'MALE', birthYear: 1990 }],
  proposedPartner: { fullName: MIXED.fullName, club: MIXED.club, birthYear: 2008 }, candidates, ...extra,
});

/**
 * Later routes win: these answer the partner review and the approve of the partner rows (rp*), the rest stays with the shared mock.
 * `state.onApprove(body, n)` may return a route.fulfill argument; `state.reviewStatus` fails the review load; `state.approveDelay` slows approve.
 */
export async function mockPartner(page, state, rows) {
  state.partnerPosts = [];
  state.reviewLoads = 0;
  await page.route('**/api/v1/admin/registrations/rp*/**', async (route) => {
    const request = route.request();
    const [, id, action] = new URL(request.url()).pathname.match(/registrations\/(rp\d)\/(.+)$/);
    const found = rows.find((r) => r.id === id);
    if (action === 'partner-review' && request.method() === 'GET') {
      state.reviewLoads += 1;
      if (state.reviewStatus) return route.fulfill({ status: state.reviewStatus, json: { error: { code: 'REGISTRATION_NOT_PENDING', message: 'Yêu cầu đăng ký không còn ở trạng thái chờ duyệt' } } });
      return route.fulfill({ json: { data: { registrationId: id, proposed: MIXED, candidates: found.candidates } } });
    }
    if (action === 'approve') {
      const body = request.postDataJSON();
      state.partnerPosts.push({ id, body });
      if (state.approveDelay) await new Promise((resolve) => setTimeout(resolve, state.approveDelay));
      return route.fulfill(state.onApprove?.(body, state.partnerPosts.length) ?? { json: { data: { id } } });
    }
    return route.fulfill({ json: { data: {} } });
  });
}
