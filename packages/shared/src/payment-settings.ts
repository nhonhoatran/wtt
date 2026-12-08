import { z } from 'zod';
import { defineAppSetting } from './app-setting-definition.js';
import { isSafeText } from './safe-text.js';

/** Banks selectable as the receiving account: NAPAS BINs of the 12 largest retail banks (SBV list of 2023-12-31). The list is data, not logic. */
export const VIETQR_BANKS: readonly { bin: string; name: string }[] = [
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970422', name: 'MB Bank' },
  { bin: '970416', name: 'ACB' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970437', name: 'HDBank' },
  { bin: '970441', name: 'VIB' },
];

/** "Chưa chọn": a non-empty value, because the generic settings page treats an empty choice as missing. */
export const BANK_NOT_SET = 'NONE';

const ACCOUNT_NUMBER_PATTERN = /^([0-9A-Z]{6,19})?$/;
const binValues = [BANK_NOT_SET, ...VIETQR_BANKS.map((bank) => bank.bin)] as [string, ...string[]];

export const MEMO_PREFIX_PATTERN = /^[A-Z0-9]{2,6}$/;

export const paymentSettings = {
  paymentMemoPrefix: defineAppSetting({
    key: 'payment.memoPrefix',
    group: 'payments',
    label: 'Tiền tố mã chuyển khoản',
    description: 'Đầu nội dung chuyển khoản của lệ phí đăng ký và hội phí (2-6 chữ in hoa hoặc số, vd KMT hoặc VTTF). Mã đã cấp giữ nguyên, vẫn tra cứu được.',
    schema: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(
        z
          .string()
          .regex(MEMO_PREFIX_PATTERN, 'Gồm 2-6 chữ in hoa hoặc số, không có khoảng trắng')
          // Membership codes are `{prefix}HV{6}`: a prefix ending in HV would let a registration code look like a membership code.
          .refine((value) => !value.endsWith('HV'), 'Tiền tố không được kết thúc bằng HV'),
      ),
    defaultValue: 'KMT',
    editor: { kind: 'text', maxLength: 6 },
  }),
  paymentBankBin: defineAppSetting({
    key: 'payment.bank.bin',
    group: 'payments',
    label: 'Ngân hàng nhận tiền',
    description: 'Ngân hàng của tài khoản nhận lệ phí đăng ký. Chọn "Chưa chọn" thì người đăng ký chưa thấy thông tin chuyển khoản và mã QR.',
    schema: z.enum(binValues),
    defaultValue: BANK_NOT_SET,
    editor: {
      kind: 'choice',
      options: [{ value: BANK_NOT_SET, label: 'Chưa chọn' }, ...VIETQR_BANKS.map((bank) => ({ value: bank.bin, label: bank.name }))],
    },
  }),
  paymentBankAccountNumber: defineAppSetting({
    key: 'payment.bank.accountNumber',
    group: 'payments',
    label: 'Số tài khoản nhận tiền',
    description: 'Từ 6 đến 19 chữ số (hoặc chữ in hoa), không có khoảng trắng.',
    schema: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(z.string().regex(ACCOUNT_NUMBER_PATTERN, 'Số tài khoản gồm 6-19 chữ số hoặc chữ in hoa, không có khoảng trắng')),
    defaultValue: '',
    editor: { kind: 'text', maxLength: 19, optional: true },
  }),
  paymentBankAccountName: defineAppSetting({
    key: 'payment.bank.accountName',
    group: 'payments',
    label: 'Tên chủ tài khoản',
    description: 'Tên chủ tài khoản hiển thị cho người đăng ký để đối chiếu khi chuyển khoản.',
    schema: z
      .string()
      .trim()
      .max(50)
      .refine(isSafeText, 'Tên chủ tài khoản chứa ký tự không hợp lệ'),
    defaultValue: '',
    editor: { kind: 'text', maxLength: 50, optional: true },
  }),
} as const;

export interface BankAccount {
  bin: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

/** The receiving account, or null unless bank, number and holder are all set and valid (then no transfer card or QR is shown). */
export function bankAccountFrom(bin: string, accountNumber: string, accountName: string): BankAccount | null {
  const bank = VIETQR_BANKS.find((item) => item.bin === bin);
  const name = accountName.trim();
  if (!bank || !accountNumber || !ACCOUNT_NUMBER_PATTERN.test(accountNumber) || !name) return null;
  return { bin: bank.bin, bankName: bank.name, accountNumber, accountName: name };
}
