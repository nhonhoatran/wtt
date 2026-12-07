import { formatVnd, type PublicMembershipView } from '@kamito/shared';
import { useId } from 'react';
import { type Dictionary, format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { formatInstantDate } from '../../lib/format-date-time';
import type { MembershipCodeAction } from '../../lib/public-account/account-action-types';
import { StatusPill } from '../common/status-pill';
import styles from './account.module.css';
import { membershipStatusTone } from './account-status-tone';
import { MembershipCodeForm } from './membership-code-form';
import { TransferDetails } from './registration-payment-panel';
import { ACCOUNT_TIME_ZONE } from './registration-form-state';

interface MyMembershipSectionProps {
  locale: Locale;
  copy: Dictionary['account'];
  authCopy: Dictionary['auth'];
  /** Null when the list could not be loaded: the section stays hidden (the failure is logged by the page) because a fee of 0 cannot be told from an unknown. */
  memberships: PublicMembershipView[] | null;
  requestCodeAction: MembershipCodeAction;
}

/** Annual membership per owned player: the year, status, amount, and while unpaid the transfer code with its QR. Hidden when there is nothing to show. */
export function MyMembershipSection({ locale, copy, authCopy, memberships, requestCodeAction }: MyMembershipSectionProps) {
  const headingId = useId();
  const t = copy.membership;
  const stateLabels: Record<string, string> = t.status;
  if (memberships === null || memberships.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className="section-title">{t.title}</h2>
      {
        <>
          <p className={styles.meta}>{t.intro}</p>
          <ul className={styles.list}>
            {memberships.map((m) => (
              <li key={`${m.player.id}-${m.year}`}>
                <article className={styles.card}>
                  <div className={styles.head}>
                    <h3 className={styles.name}>{m.player.name}</h3>
                    <StatusPill variant={membershipStatusTone(m.status)} label={stateLabels[m.status] ?? m.status} />
                  </div>
                  <p className={styles.meta}>{format(t.yearLabel, { year: String(m.year) })}</p>
                  {m.status !== 'WAIVED' && m.amountVnd > 0 && <p className={styles.meta}>{format(t.amount, { amount: formatVnd(m.amountVnd, locale) })}</p>}
                  {m.status === 'PAID' && m.paidAt && <p className={styles.meta}>{format(t.paidAt, { time: formatInstantDate(m.paidAt, locale, ACCOUNT_TIME_ZONE) })}</p>}
                  {m.status === 'WAIVED' && <p className={styles.meta}>{t.waived}</p>}
                  {m.transfer && m.code && <TransferDetails transfer={m.transfer} code={m.code} t={copy.registrations.payment} />}
                  {m.status !== 'PAID' && m.status !== 'WAIVED' && m.amountVnd > 0 && !m.transfer && !m.canRequestCode && <p className={styles.meta}>{t.noTransfer}</p>}
                  {m.canRequestCode && <MembershipCodeForm locale={locale} copy={copy} authCopy={authCopy} playerId={m.player.id} year={m.year} action={requestCodeAction} />}
                </article>
              </li>
            ))}
          </ul>
        </>
      }
    </section>
  );
}
