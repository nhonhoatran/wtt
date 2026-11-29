import type { PlayerClaimStatusName, RegistrationStatusName } from '@kamito/shared';
import { StatusPill } from '../common/status-pill';
import { accountStatusTone } from './account-status-tone';

/** Claim and registration status as the shared pill; the label comes from the caller's copy map. */
export function RegistrationStatusPill({ status, labels }: { status: PlayerClaimStatusName | RegistrationStatusName; labels: Record<string, string> }) {
  return <StatusPill variant={accountStatusTone(status)} label={labels[status] ?? status} />;
}
