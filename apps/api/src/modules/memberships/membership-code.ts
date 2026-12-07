import { ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { MEMBERSHIP_CODE_TAG } from '@kamito/shared';
import { randomCodeSuffix } from '../public-account/registrations/registration-payment-code.js';

const MAX_DRAWS = 5;

/** `{prefix}HV{6 chars}`: never the length of a registration code (`{prefix}{6}`), so a statement line is unambiguous. */
export function generateMembershipCode(prefix: string): string {
  return `${prefix}${MEMBERSHIP_CODE_TAG}${randomCodeSuffix()}`;
}

/** A code no membership holds yet; the unique index stays the backstop for a concurrent draw of the same code. */
export async function allocateMembershipCode(tx: Prisma.TransactionClient, prefix: string): Promise<string> {
  for (let attempt = 0; attempt < MAX_DRAWS; attempt += 1) {
    const code = generateMembershipCode(prefix);
    if ((await tx.membership.count({ where: { paymentCode: code } })) === 0) return code;
  }
  throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
}
