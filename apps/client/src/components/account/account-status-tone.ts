import type { PlayerClaimStatusName, RegistrationPaymentState, RegistrationStatusName } from '@kamito/shared';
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

/** Payment pill tone; null = no pill (UNPAID: the cancelled pill and the expiry line already say it). */
export function paymentStatusTone(state: RegistrationPaymentState): StatusPillVariant | null {
  switch (state) {
    case 'AWAITING':
    case 'REFUND_NEEDED': return 'pending';
    case 'PAID': return 'official';
    case 'REFUNDED': return 'scheduled';
    case 'UNPAID': return null;
  }
}

/** Membership pill tone: decided years read as official, an open code as pending, nothing yet as quiet. */
export function membershipStatusTone(status: 'NONE' | 'PENDING' | 'PAID' | 'WAIVED'): StatusPillVariant {
  switch (status) {
    case 'PAID':
    case 'WAIVED': return 'official';
    case 'PENDING': return 'pending';
    case 'NONE': return 'scheduled';
  }
}
