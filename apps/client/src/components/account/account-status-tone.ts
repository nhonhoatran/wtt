import type { PlayerClaimStatusName, RegistrationStatusName } from '@kamito/shared';
import type { StatusPillVariant } from '../common/status-pill';

/** One tone per claim/registration status; the pill itself is the shared StatusPill. */
export function accountStatusTone(status: PlayerClaimStatusName | RegistrationStatusName): StatusPillVariant {
  switch (status) {
    case 'PENDING': return 'pending';
    case 'APPROVED': return 'official';
    case 'REJECTED':
    case 'REVOKED': return 'rejected';
    case 'CANCELLED': return 'scheduled';
  }
}
