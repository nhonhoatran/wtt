'use client';

import type { PublicRegistrationView } from '@kamito/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { formatInstantDate } from '../../lib/format-date-time';
import type { CancelRegistrationAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import { EmptyState } from '../common/empty-state';
import styles from './account.module.css';
import { ACCOUNT_TIME_ZONE } from './registration-form-state';
import { RegistrationStatusPill } from './registration-status-pill';

interface MyRegistrationsSectionProps {
  locale: Locale;
  copy: Dictionary['account'];
  /** The auth dictionary: shared "sending" / generic error copy of the form helpers. */
  authCopy: Dictionary['auth'];
  registrations: PublicRegistrationView[];
  cancelAction: CancelRegistrationAction;
  flash?: 'registered' | 'review';
}

function CancelRegistrationForm({ locale, copy, authCopy, registrationId, action }: { locale: Locale; copy: Dictionary['account']; authCopy: Dictionary['auth']; registrationId: string; action: CancelRegistrationAction }) {
  const router = useRouter();
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  useEffect(() => { if (state.status === 'success') router.refresh(); }, [state, router]);
  return (
    <form
      action={formAction}
      className={styles.cancelForm}
      onSubmit={(event) => { if (!window.confirm(copy.registrations.cancelConfirm)) event.preventDefault(); }}
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="registrationId" value={registrationId} />
      <button type="submit" className={`btn-outline ${styles.button}`} disabled={pending}>{pending ? authCopy.common.sending : copy.registrations.cancel}</button>
      <AuthFormMessages state={state} successFallback={copy.registrations.cancelled} errorFallback={copy.errors.generic} />
    </form>
  );
}

export function MyRegistrationsSection({ locale, copy, authCopy, registrations, cancelAction, flash }: MyRegistrationsSectionProps) {
  const headingId = useId();
  const t = copy.registrations;
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className="section-title">{t.title}</h2>
      {flash && <p role="status" className={styles.success}>{flash === 'review' ? t.flashReview : t.flashRegistered}</p>}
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
                <p className={styles.meta}>{r.players.map((p) => p.name).join(' / ')}</p>
                {!r.byMe && <p className={styles.meta}>{t.byOther}</p>}
                {r.entryWithdrawn && <p className={styles.meta}>{t.withdrawn}</p>}
                {r.needsReview && r.status === 'PENDING' && <p className={styles.meta}>{t.needsReview}</p>}
                {r.note && <p className={styles.meta}>{t.btcNote}: {r.note}</p>}
                <p className={styles.meta}>{formatInstantDate(r.createdAt, locale, ACCOUNT_TIME_ZONE)}</p>
                {r.canCancel && <CancelRegistrationForm locale={locale} copy={copy} authCopy={authCopy} registrationId={r.id} action={cancelAction} />}
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
