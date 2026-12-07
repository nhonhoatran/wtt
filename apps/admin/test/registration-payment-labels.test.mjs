import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PAYMENT_STATE_COLORS,
  PAYMENT_STATE_LABELS,
  PAYMENT_STATE_OPTIONS,
  approveBlockedReason,
  paymentActionsOf,
  paymentCodeFromText,
  paymentDueText,
  paymentTagOf,
  undoOverdueWarning,
} from '../src/pages/event-hub/online-registration-labels.ts';
import { feeInputFormatter, feeInputParser } from '../src/pages/event-hub/sub-event-labels.ts';

const NOW = new Date('2026-12-01T10:00:00Z');
const payment = (state, dueAt = '2026-12-03T10:00:00Z') => ({ feeVnd: 150000, code: 'KMT7F3K9Q', dueAt, state, paidAt: null, paidBy: null, receipt: null, refundedAt: null, refundedBy: null });

test('every payment state has a label and the listed colour', () => {
  assert.deepEqual(Object.keys(PAYMENT_STATE_LABELS).sort(), ['AWAITING', 'PAID', 'REFUNDED', 'REFUND_NEEDED', 'UNPAID']);
  assert.equal(PAYMENT_STATE_LABELS.AWAITING, 'Chờ chuyển khoản');
  assert.equal(PAYMENT_STATE_LABELS.PAID, 'Đã thanh toán');
  assert.equal(PAYMENT_STATE_LABELS.REFUND_NEEDED, 'Cần hoàn tiền');
  assert.equal(PAYMENT_STATE_LABELS.REFUNDED, 'Đã hoàn tiền');
  assert.deepEqual(
    { AWAITING: PAYMENT_STATE_COLORS.AWAITING, PAID: PAYMENT_STATE_COLORS.PAID, REFUND_NEEDED: PAYMENT_STATE_COLORS.REFUND_NEEDED, REFUNDED: PAYMENT_STATE_COLORS.REFUNDED, UNPAID: PAYMENT_STATE_COLORS.UNPAID },
    { AWAITING: 'gold', PAID: 'green', REFUND_NEEDED: 'orange', REFUNDED: undefined, UNPAID: undefined },
  );
});

test('the filter offers the three states the API accepts', () => {
  assert.deepEqual(PAYMENT_STATE_OPTIONS.map((option) => option.value), ['AWAITING', 'PAID', 'REFUND_NEEDED']);
});

test('UNPAID shows "Hết hạn" only after the payment expiry, otherwise no tag', () => {
  assert.deepEqual(paymentTagOf(payment('UNPAID'), 'PAYMENT_EXPIRED'), { label: 'Hết hạn', color: undefined });
  assert.equal(paymentTagOf(payment('UNPAID'), 'REGISTRANT'), null);
  assert.equal(paymentTagOf(payment('UNPAID'), null), null);
  assert.deepEqual(paymentTagOf(payment('PAID'), null), { label: 'Đã thanh toán', color: 'green' });
});

test('due text reads "Hạn …" until the deadline, "Hết hạn …" once an awaiting row is past it', () => {
  const format = (iso) => `<${iso}>`;
  assert.deepEqual(paymentDueText(payment('AWAITING'), NOW, format), { text: 'Hạn <2026-12-03T10:00:00Z>', overdue: false });
  assert.deepEqual(paymentDueText(payment('AWAITING', '2026-12-01T09:00:00Z'), NOW, format), { text: 'Hết hạn <2026-12-01T09:00:00Z>', overdue: true });
  assert.equal(paymentDueText(payment('PAID', '2026-12-01T09:00:00Z'), NOW, format).overdue, false);
});

const row = (status, payment, extra = {}) => ({ status, payment, drawLocked: false, ...extra });

test('payment buttons follow the state: confirm, undo (also on refund rows, S2), refund', () => {
  assert.deepEqual(paymentActionsOf(row('PENDING', payment('AWAITING'))), ['confirm']);
  assert.deepEqual(paymentActionsOf(row('PENDING', payment('PAID'))), ['unconfirm']);
  assert.deepEqual(paymentActionsOf(row('APPROVED', payment('PAID'))), []);
  assert.deepEqual(paymentActionsOf(row('REJECTED', payment('REFUND_NEEDED'))), ['unconfirm', 'refunded']);
  assert.deepEqual(paymentActionsOf(row('REJECTED', payment('REFUNDED'))), []);
  assert.deepEqual(paymentActionsOf(row('CANCELLED', payment('UNPAID'))), []);
  assert.deepEqual(paymentActionsOf(row('PENDING', null)), []);
});

test('Duyệt is blocked by the draw lock first, then by an unpaid fee', () => {
  assert.equal(approveBlockedReason(row('PENDING', payment('AWAITING'), { drawLocked: true })), 'Nội dung đã công bố nhánh đấu');
  assert.equal(approveBlockedReason(row('PENDING', payment('AWAITING'))), 'Chưa xác nhận đã nhận tiền');
  assert.equal(approveBlockedReason(row('PENDING', payment('PAID'))), undefined);
  assert.equal(approveBlockedReason(row('PENDING', null)), undefined);
  assert.equal(approveBlockedReason(row('PENDING', null, { drawLocked: true })), 'Nội dung đã công bố nhánh đấu');
});

test('the undo dialog warns only for a PENDING row past its deadline without a receipt (S1)', () => {
  const late = '2026-12-01T09:00:00Z';
  assert.match(undoOverdueWarning(row('PENDING', payment('PAID', late)), NOW), /^Đã hết hạn chuyển khoản: /);
  assert.equal(undoOverdueWarning(row('PENDING', payment('PAID')), NOW), undefined);
  assert.equal(undoOverdueWarning(row('PENDING', { ...payment('PAID', late), receipt: { uploadedAt: late } }), NOW), undefined);
  assert.equal(undoOverdueWarning(row('REJECTED', payment('REFUND_NEEDED', late)), NOW), undefined);
});

test('a code is pulled out of a pasted bank-statement line, else the text is sent as typed', () => {
  assert.equal(paymentCodeFromText('MBVCB.123 NGUYEN VAN A chuyen khoan kmt7f3k9q FT26335'), 'KMT7F3K9Q');
  assert.equal(paymentCodeFromText('  KMT7F3K9Q '), 'KMT7F3K9Q');
  assert.equal(paymentCodeFromText(' KMT000000 '), 'KMT000000');
  assert.equal(paymentCodeFromText('  kmt 7f3k-9q '), 'kmt 7f3k-9q');
  assert.equal(paymentCodeFromText('KMT7F3K'), 'KMT7F3K');
});

// Recorded behaviour (lead decision): the first match wins; the docs say a line with several codes searches the first one.
test('a line with several codes searches the first; a code glued to more letters or digits is skipped (L1 right boundary)', () => {
  assert.equal(paymentCodeFromText('KMT7F3K9Q KMT2B4C6D'), 'KMT7F3K9Q');
  // The right boundary rejects KMTKMT7F3 (followed by K9Q); the scan then finds the real code behind the glued prefix.
  assert.equal(paymentCodeFromText('KMTKMT7F3K9Q'), 'KMT7F3K9Q');
  assert.equal(paymentCodeFromText('CK KMTEVENTS KMT7F3K9Q'), 'KMTEVENTS');
});

test('a pasted fee with a decimal part anywhere reads as whole dong', () => {
  assert.equal(feeInputParser('150,000.00'), 150000);
  assert.equal(feeInputParser('150.000,00 đ'), 150000);
  assert.equal(feeInputParser('150.000,5 đ'), 150000);
  assert.equal(feeInputParser('1,500,000.50'), 1500000);
  assert.equal(feeInputParser('1.50'), 150, 'Backspace on 1.500 still leaves 150');
  assert.equal(feeInputParser('1.5'), 15);
});

test('fee input: grouping, empty on no digits, no decimals, no sign', () => {
  assert.equal(feeInputFormatter(150000), '150.000');
  assert.equal(feeInputFormatter(0), '0');
  assert.equal(feeInputFormatter(''), '');
  assert.equal(feeInputFormatter(undefined), '');
  assert.equal(feeInputParser('150.000'), 150000);
  assert.equal(feeInputParser('150.000 đ'), 150000);
  assert.equal(feeInputParser('1,500,000'), 1500000);
  assert.equal(feeInputParser('150.000,50'), 150000);
  assert.equal(feeInputParser('150.000,00'), 150000);
  assert.equal(feeInputParser('1.50'), 150, 'Backspace on 1.500 leaves 1.50: still 150');
  assert.equal(feeInputParser('60.000.000'), 60000000, 'clamping to the maximum is the input job');
  for (const empty of ['', undefined, 'abc', '-', '-5000', ' - 5000']) assert.equal(feeInputParser(empty), null, String(empty));
});
