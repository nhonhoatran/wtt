import { describe, expect, it } from 'vitest';
import { APP_SETTING_GROUPS, appSettingRegistry, listEditableAppSettings } from './app-setting-registry.js';
import { BANK_NOT_SET, bankAccountFrom, paymentSettings, VIETQR_BANKS } from './payment-settings.js';

describe('payment settings', () => {
  it('lists 12 unique banks with 6-digit BINs', () => {
    expect(VIETQR_BANKS).toHaveLength(12);
    expect(new Set(VIETQR_BANKS.map((bank) => bank.bin)).size).toBe(12);
    for (const bank of VIETQR_BANKS) expect(bank.bin).toMatch(/^\d{6}$/);
  });

  it('registers 4 settings in the last group "payments"', () => {
    expect(APP_SETTING_GROUPS[APP_SETTING_GROUPS.length - 1]).toEqual({ key: 'payments', label: 'Thanh toán' });
    const keys = listEditableAppSettings().filter((def) => def.group === 'payments').map((def) => def.key);
    expect(keys.sort()).toEqual(['payment.bank.accountName', 'payment.bank.accountNumber', 'payment.bank.bin', 'payment.memoPrefix']);
    expect(appSettingRegistry.paymentBankBin.key).toBe('payment.bank.bin');
  });

  it('bin accepts NONE and listed banks only, with a non-empty "unset" option', () => {
    const { schema, defaultValue, editor } = paymentSettings.paymentBankBin;
    expect(defaultValue).toBe(BANK_NOT_SET);
    expect(schema.safeParse('NONE').success).toBe(true);
    expect(schema.safeParse('970436').success).toBe(true);
    expect(schema.safeParse('123456').success).toBe(false);
    expect(schema.safeParse('').success).toBe(false);
    expect(editor?.kind).toBe('choice');
    if (editor?.kind !== 'choice') return;
    expect(editor.options.map((option) => option.value)).toEqual(['NONE', ...VIETQR_BANKS.map((bank) => bank.bin)]);
    expect(editor.options[0]!.label).toBe('Chưa chọn');
  });

  it('account number is trimmed, uppercased and 6-19 alphanumerics (or empty)', () => {
    const { schema, defaultValue } = paymentSettings.paymentBankAccountNumber;
    expect(defaultValue).toBe('');
    expect(schema.parse(' 0011001234567 ')).toBe('0011001234567');
    expect(schema.parse('ab12cd')).toBe('AB12CD');
    expect(schema.parse('')).toBe('');
    expect(schema.safeParse('12 34').success).toBe(false);
    expect(schema.safeParse('12345').success).toBe(false);
    expect(schema.safeParse('1'.repeat(20)).success).toBe(false);
    expect(schema.safeParse('12-345678').success).toBe(false);
  });

  it('account name rejects control and bidi characters but keeps Vietnamese letters', () => {
    const { schema } = paymentSettings.paymentBankAccountName;
    expect(schema.parse('  NGUYỌN VĂN A  ')).toBe('NGUYỌN VĂN A');
    for (const bad of ['A\u0000B', 'A\u0007B', 'A\u007fB', 'A\u0085B', 'A\u009fB', 'A\u200eB', 'A\u200fB', 'A\u202eB', 'A\u2066B', 'A\u2069B']) {
      expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it('account name is optional text of at most 50 chars', () => {
    const { editor, defaultValue } = paymentSettings.paymentBankAccountName;
    expect(defaultValue).toBe('');
    expect(editor).toMatchObject({ kind: 'text', maxLength: 50, optional: true });
  });
});

describe('bankAccountFrom', () => {
  it('returns the account only when bank, number and holder are all set', () => {
    expect(bankAccountFrom('970436', '0011001234567', 'NGUYEN VAN A')).toEqual({
      bin: '970436',
      bankName: VIETQR_BANKS.find((bank) => bank.bin === '970436')!.name,
      accountNumber: '0011001234567',
      accountName: 'NGUYEN VAN A',
    });
    expect(bankAccountFrom('NONE', '0011001234567', 'A')).toBeNull();
    expect(bankAccountFrom('123456', '0011001234567', 'A')).toBeNull();
    expect(bankAccountFrom('970436', '', 'A')).toBeNull();
    expect(bankAccountFrom('970436', '0011001234567', '   ')).toBeNull();
  });
});
