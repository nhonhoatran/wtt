import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listQuery } from '../src/providers/list-query.ts';

const decoded = (query) => decodeURIComponent(query);

test('defaults to page 1 with nothing else', () => {
  assert.equal(listQuery(), 'page=1');
});

test('pagination, first sorter and filters keep the server contract', () => {
  const query = listQuery(
    { currentPage: 3, pageSize: 25 },
    [{ field: 'name', order: 'desc' }, { field: 'code', order: 'asc' }],
    [{ field: 'status', operator: 'eq', value: 'OPEN' }, { field: 'q', operator: 'contains', value: 'an' }],
  );
  assert.equal(decoded(query), 'page=3&pageSize=25&sort=name:desc&filter[status]=OPEN&q=an');
});

test('arrays join, empty values and conditional filters are skipped', () => {
  const query = listQuery(undefined, undefined, [
    { field: 'roles', operator: 'in', value: ['ADMIN', 'REFEREE'] },
    { field: 'none', operator: 'in', value: [] },
    { field: 'blank', operator: 'eq', value: '' },
    { field: 'gone', operator: 'eq', value: undefined },
    { field: 'isActive', operator: 'eq', value: false },
    { operator: 'or', value: [] },
  ]);
  assert.equal(decoded(query), 'page=1&filter[roles]=ADMIN,REFEREE&filter[isActive]=false');
});

test('search text with reserved characters and diacritics is encoded as one value', () => {
  const text = 'Trần & Lê=%_';
  assert.equal(new URLSearchParams(listQuery(undefined, undefined, [{ field: 'q', operator: 'contains', value: text }])).get('q'), text);
});
