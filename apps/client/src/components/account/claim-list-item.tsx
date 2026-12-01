import type { PublicClaimView } from '@kamito/shared';
import Link from 'next/link';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { formatInstantDate } from '../../lib/format-date-time';
import styles from './account.module.css';
import { formatBirthDate } from './new-profile-form-state';
import { ACCOUNT_TIME_ZONE } from './registration-form-state';
import { RegistrationStatusPill } from './registration-status-pill';

/** One claim card. A pending new profile shows the caller's own submitted values; decided ones show name/club only. */
export function ClaimListItem({ claim, locale, copy }: { claim: PublicClaimView; locale: Locale; copy: Dictionary['account'] }) {
  const t = copy.players;
  const isNew = claim.kind === 'NEW_PROFILE';
  const pending = claim.status === 'PENDING';
  const name = claim.player?.name ?? claim.proposed?.fullName ?? '';
  const club = claim.player?.club ?? claim.proposed?.club ?? null;
  const proposed = isNew && pending ? claim.proposed : null;
  const gender = proposed?.gender === 'MALE' ? copy.newProfile.genderMale : proposed?.gender === 'FEMALE' ? copy.newProfile.genderFemale : null;
  return (
    <li>
      <article className={styles.card}>
        <div className={styles.head}>
          <h3 className={styles.name}>{claim.profileSlug ? <Link className="text-link" href={`/${locale}/players/${claim.profileSlug}`}>{name}</Link> : name}</h3>
          <RegistrationStatusPill status={claim.status} labels={t.status} />
        </div>
        {isNew && <p className={styles.tag}>{copy.newProfile.kindTag}</p>}
        {proposed ? (
          <>
            <p className={styles.meta}>{copy.newProfile.submittedValues}</p>
            <dl className={styles.values}>
              <div><dt>{copy.newProfile.fullNameLabel}</dt><dd>{proposed.fullName}</dd></div>
              {gender && <div><dt>{copy.newProfile.genderLabel}</dt><dd>{gender}</dd></div>}
              {proposed.birthDate && <div><dt>{copy.newProfile.birthDateLabel}</dt><dd>{formatBirthDate(proposed.birthDate)}</dd></div>}
              {proposed.club && <div><dt>{copy.newProfile.clubValueLabel}</dt><dd>{proposed.club}</dd></div>}
            </dl>
          </>
        ) : (
          club && <p className={styles.meta}>{club}</p>
        )}
        <p className={styles.meta}>{formatInstantDate(claim.createdAt, locale, ACCOUNT_TIME_ZONE)}</p>
        {pending && !isNew && <p className={styles.meta}>{t.verifyHint}</p>}
        {claim.note && <p className={styles.meta}>{t.btcNote}: {claim.note}</p>}
      </article>
    </li>
  );
}
