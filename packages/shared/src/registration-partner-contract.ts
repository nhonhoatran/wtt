import type { AdminPlayerCandidate } from './online-registration-admin-contract.js';

/**
 * Typed doubles partner (P25a). The request bodies live next to the schemas they extend, to keep the module graph acyclic:
 * `proposedPartnerBody` + `createRegistrationBody.partner` in public-account-contract, `partnerDecisionBody` + `registrationApproveBody.partner`
 * in online-registration-admin-contract. This file holds what is only about the review.
 */

/** Admin-only registration flag: the second player was typed by the registrant and has no profile yet. Never shown to visitors. */
export const REGISTRATION_FLAG_PROPOSED_PARTNER = 'PROPOSED_PARTNER';

/** `GET /admin/registrations/:id/partner-review`: the typed partner (full birth date, erased at decision) and possible duplicates. */
export interface AdminPartnerReview {
  registrationId: string;
  proposed: { fullName: string; gender: 'MALE' | 'FEMALE'; birthDate: string; club: string | null };
  /** At most 10. */
  candidates: AdminPlayerCandidate[];
  /** Switch membership.requiredForEntry: a profile created inside the approval has no membership, so BTC creates it first and links it. */
  membershipRequired: boolean;
}
