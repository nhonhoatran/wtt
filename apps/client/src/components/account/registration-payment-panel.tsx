import { formatVnd, type PublicRegistrationPayment, type PublicRegistrationView } from '@kamito/shared';
import { type Dictionary, format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { formatMatchTime } from '../../lib/format-date-time';
import type { ReceiptUploadAction } from '../../lib/public-account/account-action-types';
import { CopyButton } from '../common/copy-button';
import { StatusPill } from '../common/status-pill';
import styles from './account.module.css';
import { paymentStatusTone } from './account-status-tone';
import { PaymentQr } from './payment-qr';
import { ACCOUNT_TIME_ZONE } from './registration-form-state';
import { ReceiptUploadForm } from './receipt-upload-form';

type PaymentCopy = Dictionary['account']['registrations']['payment'];

const isPast = (iso: string): boolean => Date.parse(iso) <= Date.now();

function Value({ label, value, labels }: { label: string; value: string; /** Set on the values a visitor copies into the bank app. */ labels?: PaymentCopy }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {labels && (
          <CopyButton
            value={value} label={labels.copy} copiedLabel={labels.copied} failedLabel={labels.copyFailed} subject={label}
            className={`btn-outline ${styles.copy}`} statusClassName={styles.copyStatus} errorClassName={styles.copyError}
          />
        )}
      </dd>
    </div>
  );
}

export function TransferDetails({ transfer, code, t }: { transfer: NonNullable<PublicRegistrationPayment['transfer']>; code: string; t: PaymentCopy }) {
  return (
    <div className={styles.transfer}>
      <dl className={styles.values}>
        <Value label={t.bank} value={transfer.bankName} />
        <Value label={t.accountNumber} value={transfer.accountNumber} labels={t} />
        <Value label={t.accountName} value={transfer.accountName} />
        <Value label={t.code} value={code} labels={t} />
      </dl>
      <PaymentQr payload={transfer.qrPayload} label={t.qrLabel} hint={t.qrHint} />
    </div>
  );
}

interface RegistrationPaymentPanelProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  registration: PublicRegistrationView;
  receiptAction: ReceiptUploadAction;
}

/**
 * Fee, deadline, bank details, QR and receipt form of one registration card; renders nothing for a free registration.
 * "Overdue" is judged here on top of the API flags (`transfer`, `canUploadReceipt`), so the two clocks never disagree on screen.
 */
export function RegistrationPaymentPanel({ locale, copy, authCopy, registration, receiptAction }: RegistrationPaymentPanelProps) {
  const { payment, cancelReason } = registration;
  if (!payment) return null;
  const t = copy.registrations.payment;
  const tone = paymentStatusTone(payment.state);
  const stateLabels: Record<string, string> = t.state;
  const amount = formatVnd(payment.feeVnd, locale);
  const time = (iso: string) => formatMatchTime(iso, locale, ACCOUNT_TIME_ZONE);
  const awaiting = payment.state === 'AWAITING';
  const overdue = awaiting && isPast(payment.dueAt);
  const open = awaiting && !overdue;
  const sentAt = payment.receiptUploadedAt ? time(payment.receiptUploadedAt) : null;
  return (
    <div className={styles.payment}>
      <p className={`${styles.meta} ${styles.feeLine}`}>
        {format(t.fee, { amount })}
        {tone && <StatusPill variant={tone} label={stateLabels[payment.state] ?? payment.state} />}
      </p>
      {overdue && <p className={styles.meta}>{sentAt ? format(t.receiptSentOverdue, { time: sentAt }) : t.overdue}</p>}
      {open && <p className={styles.meta}>{format(t.dueBy, { time: time(payment.dueAt) })}</p>}
      {open && !payment.transfer && <p className={styles.meta}>{t.noTransfer}</p>}
      {open && payment.transfer && <TransferDetails transfer={payment.transfer} code={payment.code} t={t} />}
      {open && sentAt && <p className={styles.meta}>{format(t.receiptSentAt, { time: sentAt })}</p>}
      {open && payment.canUploadReceipt && <ReceiptUploadForm locale={locale} copy={copy} authCopy={authCopy} registrationId={registration.id} action={receiptAction} />}
      {payment.state === 'PAID' && payment.paidAt && <p className={styles.meta}>{format(t.paidAt, { time: time(payment.paidAt) })}</p>}
      {payment.state === 'REFUND_NEEDED' && <p className={styles.meta}>{format(t.refundNeeded, { amount })}</p>}
      {payment.state === 'REFUNDED' && <p className={styles.meta}>{t.refunded}</p>}
      {cancelReason === 'PAYMENT_EXPIRED' && <p className={styles.meta}>{t.expired}</p>}
    </div>
  );
}
