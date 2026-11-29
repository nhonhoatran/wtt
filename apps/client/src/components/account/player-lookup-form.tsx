'use client';

import { PUBLIC_LOOKUP_MAX, PUBLIC_LOOKUP_MIN, type PublicPlayerLookupItem } from '@kamito/shared';
import { type KeyboardEvent, type ReactNode, useState } from 'react';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import type { LookupPurpose, PlayerLookupAction } from '../../lib/public-account/account-action-types';
import { AuthField } from '../auth/auth-field';
import { EmptyState } from '../common/empty-state';
import styles from './account.module.css';

type Phase = { name: 'idle' } | { name: 'loading' } | { name: 'done'; items: PublicPlayerLookupItem[] } | { name: 'failed'; message: string };

interface PlayerLookupFormProps {
  locale: Locale;
  copy: Dictionary['account'];
  label: string;
  hint?: string;
  purpose: LookupPurpose;
  subEventId?: string;
  lookupAction: PlayerLookupAction;
  /** Inside another <form> (registration) the lookup is a button, not a nested form. */
  nested?: boolean;
  /** Per-result action; rendered inside the result row. */
  renderAction: (item: PublicPlayerLookupItem) => ReactNode;
  /** Reports the settled result count so the caller can open its "not found" help. */
  onSearched?: (count: number) => void;
}

/** Button-triggered search (the proxy limits POST rate); at most 10 rows, announced through a polite live region. */
export function PlayerLookupForm({ locale, copy, label, hint, purpose, subEventId, lookupAction, nested = false, renderAction, onSearched }: PlayerLookupFormProps) {
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const canSearch = query.trim().length >= PUBLIC_LOOKUP_MIN && phase.name !== 'loading';

  async function search() {
    if (!canSearch) return;
    setPhase({ name: 'loading' });
    try {
      const result = await lookupAction({ q: query.trim(), purpose, subEventId, locale });
      if (result.ok) {
        setPhase({ name: 'done', items: result.items });
        onSearched?.(result.items.length);
      } else setPhase({ name: 'failed', message: result.message });
    } catch {
      setPhase({ name: 'failed', message: copy.errors.generic });
    }
  }

  const field = (
    <div className={styles.lookupRow}>
      <AuthField
        name={nested ? '' : 'q'} type="search" label={label} hint={hint} value={query} maxLength={PUBLIC_LOOKUP_MAX} autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={nested ? (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); void search(); } } : undefined}
      />
      <button type={nested ? 'button' : 'submit'} className={`btn-outline ${styles.button}`} disabled={!canSearch} onClick={nested ? () => void search() : undefined}>{copy.players.searchButton}</button>
    </div>
  );

  return (
    <>
      {nested ? <div>{field}</div> : <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void search(); }}>{field}</form>}
      <div aria-live="polite" className={styles.results}>
        {phase.name === 'failed' && <p role="alert" className={styles.error}>{phase.message}</p>}
        {phase.name === 'done' && phase.items.length === 0 && <EmptyState text={copy.players.noResults} />}
        {phase.name === 'done' && phase.items.length > 0 && (
          <ul className={styles.list}>
            {phase.items.slice(0, 10).map((item) => (
              <li key={item.id} className={styles.result}>
                <div className={styles.resultText}>
                  <span>{item.name}</span>
                  {item.club && <span className={styles.meta}>{item.club}</span>}
                </div>
                {renderAction(item)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
