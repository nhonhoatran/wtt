import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminListQuery, adminListUrl } from '../src/api/admin-list-url.ts';

test('page, pageSize, sort, filters and q follow the list contract in a fixed order', () => {
  const query = adminListQuery({ q: 'nam', filters: { status: 'OPEN', tableId: 't1' }, sort: 'matchNo:asc', pageSize: 20, page: 2 });
  assert.equal(decodeURIComponent(query), 'page=2&pageSize=20&sort=matchNo:asc&filter[status]=OPEN&filter[tableId]=t1&q=nam');
});

test('sort objects, numbers and booleans are written as the API expects', () => {
  assert.equal(decodeURIComponent(adminListQuery({ sort: { field: 'name', order: 'desc' }, filters: { isActive: true, round: 3 } })), 'sort=name:desc&filter[isActive]=true&filter[round]=3');
});

test('arrays join with commas; empty, null and undefined values are left out', () => {
  const filters = { roundId: ['r1', 'r2'], none: [], blank: '', gone: null, missing: undefined, off: false };
  assert.equal(decodeURIComponent(adminListQuery({ filters })), 'filter[roundId]=r1,r2&filter[off]=false');
});

test('page 1 is sent when given, and left out when not (unpaged lists)', () => {
  assert.equal(adminListQuery({ page: 1 }), 'page=1');
  assert.equal(adminListQuery({ filters: { kind: 'MS' } }), 'filter%5Bkind%5D=MS');
  assert.equal(adminListQuery({}), '');
});

test('reserved characters, diacritics, % and _ are percent-encoded and survive a round trip', () => {
  const q = 'Nguyễn & Trần=100%_x?#';
  const query = adminListQuery({ q, filters: { club: 'A&B=C' } });
  const parsed = new URLSearchParams(query);
  assert.equal(parsed.get('q'), q);
  assert.equal(parsed.get('filter[club]'), 'A&B=C');
  assert.ok(!query.includes('&B=C'), 'an ampersand inside a value must not split the query');
  assert.ok(query.includes('100%25_x'), '% is encoded, _ is not reserved');
});

test('extra parameters are appended unchanged and adminListUrl joins the path', () => {
  assert.equal(adminListUrl('/admin/events/e1/matches', { page: 1, extra: { include: 'none' } }), '/admin/events/e1/matches?page=1&include=none');
});
