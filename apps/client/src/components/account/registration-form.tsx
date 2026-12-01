'use client';

import { formatVnd, type PublicPlayerLookupItem, type PublicRegistrationContext } from '@kamito/shared';
import Link from 'next/link';
import { useState } from 'react';
import { type Dictionary, format } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { pickLocalized } from '../../i18n/pick-localized';
import { formatInstantDate } from '../../lib/format-date-time';
import type { PlayerLookupAction, RegistrationAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import { EmptyState } from '../common/empty-state';
import { AccountSelectField } from './account-select-field';
import styles from './account.module.css';
import { PlayerLookupForm } from './player-lookup-form';
import { isRegistrationValid, needsPartner, openSubEvents } from './registration-form-state';

interface RegistrationFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  /** The auth dictionary: shared "sending" / generic error copy of the form helpers. */
  authCopy: Dictionary['auth'];
  context: PublicRegistrationContext;
  lookupAction: PlayerLookupAction;
  /** Redirects to /account on success, so there is no success state to render here. */
  submitAction: RegistrationAction;
}

export function RegistrationForm({ locale, copy, authCopy, context, lookupAction, submitAction }: RegistrationFormProps) {
  const t = copy.register;
  const [state, formAction, pending] = useAuthAction(submitAction, authCopy);
  const [subEventId, setSubEventId] = useState('');
  const [playerId, setPlayerId] = useState(context.myPlayers.length === 1 ? (context.myPlayers[0]?.id ?? '') : '');
  const [partner, setPartner] = useState<PublicPlayerLookupItem | null>(null);

  const { event, windowState } = context;
  const accountHref = `/${locale}/account`;
  if (windowState !== 'OPEN') {
    const opensAt = event.registration?.opensAt;
    return <EmptyState text={windowState === 'NOT_YET_OPEN' && opensAt ? format(t.notYetOpen, { date: formatInstantDate(opensAt, locale, event.timezone) }) : t.closed} />;
  }
  const open = openSubEvents(context.subEvents);
  if (open.length === 0) return <EmptyState text={t.drawLocked} />;
  if (context.myPlayers.length === 0) {
    return (
      <>
        <EmptyState text={t.noPlayers} />
        <Link href={accountHref} className="text-link">{copy.players.title}</Link>
      </>
    );
  }

  const chosen = open.find((s) => s.id === subEventId);
  const doubles = needsPartner(chosen);
  const valid = isRegistrationValid({ subEventId, playerId, partnerId: partner?.id ?? '' }, context.subEvents);

  return (
    <form action={formAction} className={styles.form}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="eventSlug" value={event.slug} />
      {doubles && partner && <input type="hidden" name="partnerId" value={partner.id} />}
      <AuthFormMessages state={state} successFallback="" errorFallback={copy.errors.generic} />
      <AccountSelectField name="subEventId" label={t.subEventLabel} required value={subEventId} onChange={(e) => { setSubEventId(e.target.value); setPartner(null); }}>
        <option value="" disabled />
        {open.map((s) => <option key={s.id} value={s.id}>{pickLocalized(locale, s.name, s.nameEn)}</option>)}
      </AccountSelectField>
      {chosen && chosen.feeVnd > 0 && (
        <p role="status" className={styles.meta}>
          {format(doubles ? t.feeDoubles : t.feeSingles, { amount: formatVnd(chosen.feeVnd, locale), hours: event.paymentDeadlineHours })}
        </p>
      )}
      <AccountSelectField name="playerId" label={t.playerLabel} required value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
        <option value="" disabled />
        {context.myPlayers.map((p) => <option key={p.id} value={p.id}>{p.club ? `${p.name} (${p.club})` : p.name}</option>)}
      </AccountSelectField>
      {doubles && (
        <>
          <PlayerLookupForm
            locale={locale} copy={copy} nested purpose="partner" subEventId={subEventId} lookupAction={lookupAction}
            label={t.partnerSearch} hint={t.partnerHint}
            renderAction={(item) => (
              <button type="button" className={`btn-outline ${styles.button}`} onClick={() => setPartner(item)}>
                {t.pickPartner}<span className="visually-hidden">: {item.name}</span>
              </button>
            )}
          />
          {partner && <p role="status" className={styles.meta}>{t.partnerChosen}: {partner.name}{partner.club ? ` (${partner.club})` : ''}</p>}
        </>
      )}
      <button type="submit" className={`btn-primary ${styles.button}`} disabled={pending || !valid}>{pending ? authCopy.common.sending : t.submit}</button>
    </form>
  );
}
