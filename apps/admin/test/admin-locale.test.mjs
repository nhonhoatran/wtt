import assert from 'node:assert/strict';
import { test } from 'node:test';

// A tiny localStorage, installed before the store module reads it at import time.
const data = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) },
});
data.set('kamito.admin.locale', 'fr');

const store = await import('../src/i18n/admin-locale-store.ts');
const { MENU_GROUPS } = await import('../src/layout/menu-groups.ts');
const { MENU_LABELS_EN, ROLE_LABELS_EN, localizeMenuGroups } = await import('../src/layout/menu-labels-en.ts');
const { vi } = await import('../src/i18n/vi.ts');
const { en } = await import('../src/i18n/en.ts');
const { pickCopy } = await import('../src/i18n/define-copy.ts');

test('a stored value other than vi/en is ignored', () => {
  assert.equal(store.readStoredAdminLocale(), undefined);
  assert.equal(store.getAdminLocale(), 'vi');
  assert.equal(store.isAdminLocale('en'), true);
  assert.equal(store.isAdminLocale('EN'), false);
  assert.equal(store.isAdminLocale(''), false);
});

test('choosing English is remembered; the flag off forces Vietnamese and forgets the choice', () => {
  store.setAdminLocale('en');
  assert.equal(store.getAdminLocale(), 'en');
  assert.equal(data.get('kamito.admin.locale'), 'en');
  assert.equal(store.readStoredAdminLocale(), 'en');

  store.applyAdminEnglishFlag(true);
  assert.equal(store.getAdminLocale(), 'en', 'switch on keeps the remembered choice');

  store.applyAdminEnglishFlag(false);
  assert.equal(store.getAdminLocale(), 'vi');
  assert.equal(data.has('kamito.admin.locale'), false);
});

test('the language also sets html[lang] and the date library locale', async () => {
  globalThis.document = { documentElement: { lang: '' } };
  const { default: dayjs } = await import('dayjs');
  store.setAdminLocale('en');
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(dayjs.locale(), 'en');
  store.applyAdminEnglishFlag(false);
  assert.equal(document.documentElement.lang, 'vi');
  assert.equal(dayjs.locale(), 'vi');
  delete globalThis.document;
});

test('copy objects follow the language in use (outside React)', () => {
  const copy = { vi: { hi: 'Xin chào' }, en: { hi: 'Hello' } };
  store.setAdminLocale('en');
  assert.equal(pickCopy(copy).hi, 'Hello');
  store.applyAdminEnglishFlag(false);
  assert.equal(pickCopy(copy).hi, 'Xin chào');
});

test('every menu group and item key has an English label', () => {
  for (const group of MENU_GROUPS) {
    assert.ok(MENU_LABELS_EN.groups[group.key], `group ${group.key}`);
    for (const item of group.items) assert.ok(MENU_LABELS_EN.items[item.key], `item ${item.key}`);
  }
});

test('localizeMenuGroups: Vietnamese is the same object, English only swaps labels', () => {
  assert.equal(localizeMenuGroups(MENU_GROUPS, 'vi'), MENU_GROUPS);
  const english = localizeMenuGroups(MENU_GROUPS, 'en');
  assert.equal(english.length, MENU_GROUPS.length);
  for (const [i, group] of english.entries()) {
    assert.equal(group.key, MENU_GROUPS[i].key);
    assert.deepEqual(group.items.map((item) => item.path), MENU_GROUPS[i].items.map((item) => item.path));
    assert.deepEqual(group.items.map((item) => item.icon), MENU_GROUPS[i].items.map((item) => item.icon));
  }
  assert.equal(english.find((g) => g.key === 'tournaments').label, 'Tournaments');
  assert.equal(english[0].items.find((item) => item.key === 'event-types').label, 'Tournament types');
});

test('every Refine key of the Vietnamese dictionary has a non-empty English text with the same placeholders', () => {
  const placeholders = (text) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
  for (const [key, text] of Object.entries(vi)) {
    assert.ok(en[key]?.trim(), `en.${key}`);
    assert.equal(placeholders(en[key]), placeholders(text), `placeholders of ${key}`);
  }
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
});

test('role labels: all four roles, none empty', () => {
  for (const role of ['ADMIN', 'RESULTS_OPERATOR', 'UMPIRE', 'CHIEF_REFEREE']) assert.ok(ROLE_LABELS_EN[role]?.trim(), role);
});

const flatten = (value, path = '') =>
  typeof value === 'function' ? [[path, 'fn']] : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => flatten(v, `${path}.${k}`)) : [[path, value]];

test('each copy table has the same keys in both languages and no empty English text', async () => {
  const modules = [
    ['../src/pages/login-copy.ts', 'LOGIN_COPY'],
    ['../src/layout/shell-copy.ts', 'SHELL_COPY'],
    ['../src/components/common-copy.ts', 'COMMON_COPY'],
    ['../src/api/request-copy.ts', 'REQUEST_COPY'],
    ['../src/pages/settings-copy.ts', 'SETTINGS_COPY'],
    ['../src/pages/dashboard/dashboard-copy.ts', 'DASHBOARD_COPY'],
    ['../src/resources/events/event-list-copy.ts', 'EVENT_LIST_COPY'],
  ];
  for (const [file, name] of modules) {
    const copy = (await import(file))[name];
    assert.deepEqual(flatten(copy.en).map(([k]) => k).sort(), flatten(copy.vi).map(([k]) => k).sort(), `${name} keys`);
    for (const [key, text] of flatten(copy.en)) assert.ok(text === 'fn' || String(text).trim() !== '', `${name}${key} is empty`);
  }
});

test('the group labels API sends are Vietnamese; English covers each registered group', async () => {
  const { APP_SETTING_GROUPS } = await import('@kamito/shared');
  const { SETTING_GROUP_LABELS_EN } = await import('../src/pages/settings-copy.ts');
  for (const group of APP_SETTING_GROUPS) assert.ok(SETTING_GROUP_LABELS_EN[group.key], group.key);
});
