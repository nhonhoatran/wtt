import type { PrismaClient } from '@kamito/db';

export interface PublicAuthExpirySweepResult {
  mails: number;
  sessions: number;
  verifications: number;
}

/**
 * Removes expired outbox rows (they hold plaintext one-time tokens), expired public sessions and expired
 * verification rows; Better Auth never cleans up the latter two. Idempotent, so a retry is harmless.
 */
export async function sweepExpiredPublicAuth(
  prisma: Pick<PrismaClient, 'publicAuthMail' | 'publicSession' | 'publicVerification'>,
  now: Date = new Date(),
): Promise<PublicAuthExpirySweepResult> {
  const expired = { expiresAt: { lt: now } };
  const [mails, sessions, verifications] = await Promise.all([
    prisma.publicAuthMail.deleteMany({ where: expired }),
    prisma.publicSession.deleteMany({ where: expired }),
    prisma.publicVerification.deleteMany({ where: expired }),
  ]);
  return { mails: mails.count, sessions: sessions.count, verifications: verifications.count };
}
