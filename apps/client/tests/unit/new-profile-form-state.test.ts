import { expect, it } from 'vitest';
import { formatBirthDate, isBirthDateValid, isNewProfileValid, todayIso } from '../../src/components/account/new-profile-form-state';

const today = '2026-11-29';
const ok = { fullName: 'Nguyen Van A', gender: 'MALE', birthDate: '2010-03-07' };

it('formats the birth date as DD/MM/YYYY and leaves other text alone', () => {
  expect(formatBirthDate('2010-03-07')).toBe('07/03/2010');
  expect(formatBirthDate('soon')).toBe('soon');
});

it('todayIso is the UTC day', () => {
  expect(todayIso(new Date('2026-11-29T23:30:00Z'))).toBe('2026-11-29');
});

it.each([
  ['2010-03-07', true],
  ['2026-11-29', true],
  ['2026-11-30', false],
  ['1899-12-31', false],
  ['1900-01-01', true],
  ['2010-02-30', false],
  ['', false],
])('birth date %s valid=%s', (value, valid) => {
  expect(isBirthDateValid(value, today)).toBe(valid);
});

it('requires name, gender and birth date', () => {
  expect(isNewProfileValid(ok, today)).toBe(true);
  expect(isNewProfileValid({ ...ok, fullName: ' A ' }, today)).toBe(false);
  expect(isNewProfileValid({ ...ok, fullName: 'x'.repeat(121) }, today)).toBe(false);
  expect(isNewProfileValid({ ...ok, gender: '' }, today)).toBe(false);
  expect(isNewProfileValid({ ...ok, gender: 'OTHER' }, today)).toBe(false);
  expect(isNewProfileValid({ ...ok, birthDate: '2030-01-01' }, today)).toBe(false);
});
