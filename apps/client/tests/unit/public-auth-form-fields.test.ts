import { publicEmailBody, publicResetPasswordBody, publicSignUpBody } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { formText, parseAuthForm, readLocale, validationState } from '../../src/lib/public-auth/auth-form-fields';

const copy = getDictionary('en').auth;
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const signUp = { name: '  Ann  ', email: '  Ann@Example.COM ', password: 'x'.repeat(8), locale: 'en', acceptPrivacy: true };

describe('readLocale / formText', () => {
  it('falls back to vi for missing, unknown or non-string locale', () => {
    expect(readLocale(form({ locale: 'en' }))).toBe('en');
    expect(readLocale(form({ locale: 'fr' }))).toBe('vi');
    expect(readLocale(new FormData())).toBe('vi');
    const file = new FormData();
    file.set('locale', new Blob(['en']));
    expect(readLocale(file)).toBe('vi');
  });

  it('returns raw text without trimming and empty for missing fields', () => {
    expect(formText(form({ password: ' pw ' }), 'password')).toBe(' pw ');
    expect(formText(new FormData(), 'password')).toBe('');
  });
});

describe('parseAuthForm', () => {
  it('trims and lowercases email, trims name, keeps the password as typed', () => {
    const result = parseAuthForm(publicSignUpBody, { ...signUp, password: ' pass word ' }, copy);
    expect(result).toMatchObject({ ok: true, data: { name: 'Ann', email: 'ann@example.com', password: ' pass word ' } });
  });

  it('enforces password bounds 8 and 128', () => {
    for (const [password, ok] of [['x'.repeat(7), false], ['x'.repeat(8), true], ['x'.repeat(128), true], ['x'.repeat(129), false]] as const) {
      expect(parseAuthForm(publicSignUpBody, { ...signUp, password }, copy).ok).toBe(ok);
    }
    expect(parseAuthForm(publicSignUpBody, { ...signUp, password: 'short' }, copy))
      .toEqual({ ok: false, state: { status: 'error', fieldErrors: { password: copy.validation.password } } });
  });

  it('enforces name bounds 1 and 120', () => {
    expect(parseAuthForm(publicSignUpBody, { ...signUp, name: '   ' }, copy).ok).toBe(false);
    expect(parseAuthForm(publicSignUpBody, { ...signUp, name: 'n'.repeat(120) }, copy).ok).toBe(true);
    expect(parseAuthForm(publicSignUpBody, { ...signUp, name: 'n'.repeat(121) }, copy))
      .toMatchObject({ ok: false, state: { fieldErrors: { name: copy.validation.name } } });
  });

  it('rejects an invalid email with the email message', () => {
    expect(parseAuthForm(publicEmailBody, { email: 'nope', locale: 'vi' }, copy))
      .toEqual({ ok: false, state: { status: 'error', fieldErrors: { email: copy.validation.email } } });
  });

  it('requires privacy consent as a form-level message', () => {
    expect(parseAuthForm(publicSignUpBody, { ...signUp, acceptPrivacy: false }, copy))
      .toEqual({ ok: false, state: { status: 'error', message: copy.validation.privacyRequired } });
  });

  it('maps newPassword issues to the password field and bad tokens to the token field', () => {
    expect(parseAuthForm(publicResetPasswordBody, { token: '', newPassword: 'short' }, copy))
      .toEqual({ ok: false, state: { status: 'error', fieldErrors: { token: copy.validation.token, password: copy.validation.password } } });
  });
});

describe('validationState', () => {
  it('falls back to the generic error for unknown keys', () => {
    expect(validationState(['whatever'], copy)).toEqual({ status: 'error', message: copy.common.error });
    expect(validationState([], copy)).toEqual({ status: 'error', message: copy.common.error });
  });
});
