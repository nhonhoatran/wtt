'use client';

import type { PublicClaimView } from '@kamito/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { ClaimAction, NewProfileClaimAction, PlayerLookupAction } from '../../lib/public-account/account-action-types';
import { AuthFormMessages } from '../auth/auth-form-messages';
import { useAuthAction } from '../auth/use-auth-action';
import { EmptyState } from '../common/empty-state';
import styles from './account.module.css';
import { ClaimListItem } from './claim-list-item';
import { NewProfileRequestForm } from './new-profile-request-form';
import { PlayerLookupForm } from './player-lookup-form';

interface MyPlayersSectionProps {
  locale: Locale;
  copy: Dictionary['account'];
  /** The auth dictionary: shared "sending" / generic error copy of the form helpers. */
  authCopy: Dictionary['auth'];
  claims: PublicClaimView[];
  lookupAction: PlayerLookupAction;
  claimAction: ClaimAction;
  newProfileAction: NewProfileClaimAction;
}

/** Claim button for one lookup result: its own form so each row keeps its own pending and result state. */
function ClaimPlayerForm({ locale, copy, authCopy, playerId, action }: { locale: Locale; copy: Dictionary['account']; authCopy: Dictionary['auth']; playerId: string; action: ClaimAction }) {
  const router = useRouter();
  const [state, formAction, pending] = useAuthAction(action, authCopy);
  useEffect(() => { if (state.status === 'success') router.refresh(); }, [state, router]);
  return (
    <form action={formAction} className={styles.resultAction}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="playerId" value={playerId} />
      <button type="submit" className={`btn-outline ${styles.button}`} disabled={pending || state.status === 'success'}>{pending ? authCopy.common.sending : copy.players.claimButton}</button>
      <AuthFormMessages state={state} successFallback={copy.players.claimSent} errorFallback={copy.errors.generic} />
    </form>
  );
}

export function MyPlayersSection({ locale, copy, authCopy, claims, lookupAction, claimAction, newProfileAction }: MyPlayersSectionProps) {
  const headingId = useId();
  const [newProfileOpen, setNewProfileOpen] = useState(false);
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className="section-title">{copy.players.title}</h2>
      <p className={styles.meta}>{copy.players.intro}</p>
      {claims.length === 0 ? (
        <EmptyState text={copy.players.empty} />
      ) : (
        <ul className={styles.list}>
          {claims.map((claim) => <ClaimListItem key={claim.id} claim={claim} locale={locale} copy={copy} />)}
        </ul>
      )}
      <PlayerLookupForm
        locale={locale} copy={copy} purpose="claim" lookupAction={lookupAction}
        label={copy.players.searchLabel} hint={copy.players.searchHint}
        onSearched={(count) => { if (count === 0) setNewProfileOpen(true); }}
        renderAction={(item) => <ClaimPlayerForm locale={locale} copy={copy} authCopy={authCopy} playerId={item.id} action={claimAction} />}
      />
      <NewProfileRequestForm locale={locale} copy={copy} authCopy={authCopy} action={newProfileAction} open={newProfileOpen} onOpenChange={setNewProfileOpen} />
    </section>
  );
}
