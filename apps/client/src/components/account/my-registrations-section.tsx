import type { PublicRegistrationView } from '@kamito/shared';
import Link from 'next/link';
import { useId } from 'react';
import { type Dictionary, format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { formatInstantDate } from '../../lib/format-date-time';
import type { CancelRegistrationAction, ReceiptUploadAction } from '../../lib/public-account/account-action-types';
import { EmptyState } from '../common/empty-state';
import styles from './account.module.css';
import { CancelRegistrationForm } from './cancel-registration-form';
import { ACCOUNT_TIME_ZONE } from './registration-form-state';
import { RegistrationPaymentPanel } from './registration-payment-panel';
import { RegistrationStatusPill } from './registration-status-pill';

interface MyRegistrationsSectionProps {
  locale: Locale;
  copy: Dictionary['account'];
  /** The auth dictionary: shared "sending" / generic error copy of the form helpers. */
  authCopy: Dictionary['auth'];
  registrations: PublicRegistrationView[];
  cancelAction: CancelRegistrationAction;
  receiptAction: ReceiptUploadAction;
  flash?: 'registered' | 'review' | 'pay';
}

/** Paid money and a sent receipt both need a refund conversation; the plain text is for everything else. */
function cancelConfirmKind(r: PublicRegistrationView): 'plain' | 'receipt' | 'paid' {
  if (r.payment?.state === 'PAID') return 'paid';
  return r.payment?.state === 'AWAITING' && r.payment.receiptUploadedAt ? 'receipt' : 'plain';
}

const FLASH_KEY = { registered: 'flashRegistered', review: 'flashReview', pay: 'flashPay' } as const;

export function MyRegistrationsSection({ locale, copy, authCopy, registrations, cancelAction, receiptAction, flash }: MyRegistrationsSectionProps) {
  const headingId = useId();
  const t = copy.registrations;
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className="section-title">{t.title}</h2>
      {flash && <p role="status" className={styles.success}>{t[FLASH_KEY[flash]]}</p>}
      {registrations.length === 0 ? (
        <EmptyState text={t.empty} />
      ) : (
        <ul className={styles.list}>
          {registrations.map((r) => (
            <li key={r.id}>
              <article className={styles.card}>
                <div className={styles.head}>
                  <h3 className={styles.name}><Link className="text-link" href={`/${locale}/events/${r.event.slug}`}>{pickLocalized(locale, r.event.name, r.event.nameEn)}</Link></h3>
                  <RegistrationStatusPill status={r.status} labels={t.status} />
                </div>
                <p className={styles.meta}>{pickLocalized(locale, r.subEvent.name, r.subEvent.nameEn)}</p>
                <p className={styles.meta}>{[...r.players.map((p) => p.name), ...(r.proposedPartner ? [format(t.partnerPending, { name: r.proposedPartner.name })] : [])].join(' / ')}</p>
                {!r.byMe && <p className={styles.meta}>{t.byOther}</p>}
                {r.entryWithdrawn && <p className={styles.meta}>{t.withdrawn}</p>}
                {r.needsReview && r.status === 'PENDING' && <p className={styles.meta}>{t.needsReview}</p>}
                {r.note && <p className={styles.meta}>{t.btcNote}: {r.note}</p>}
                <p className={styles.meta}>{formatInstantDate(r.createdAt, locale, ACCOUNT_TIME_ZONE)}</p>
                <RegistrationPaymentPanel locale={locale} copy={copy} authCopy={authCopy} registration={r} receiptAction={receiptAction} />
                {r.answers.length > 0 && (
                  <>
                    <p className={styles.meta}>{t.answers}</p>
                    <dl className={styles.values}>
                      {r.answers.map((answer) => (
                        <div key={answer.questionId}>
                          <dt>{pickLocalized(locale, answer.label, answer.labelEn)}</dt>
                          <dd className={styles.answerValue}>{typeof answer.value === 'boolean' ? (answer.value ? t.answerYes : t.answerNo) : answer.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                {r.canCancel && (
                  <CancelRegistrationForm locale={locale} copy={copy} authCopy={authCopy} registrationId={r.id} confirm={cancelConfirmKind(r)} action={cancelAction} />
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
