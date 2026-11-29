import type { PrismaClient } from '@kamito/db';
import { safeErrorSummary } from '@kamito/shared';
import type { Logger } from 'pino';
import { buildPublicMailLink, renderPublicMail, type PublicMailLocale } from './public-mail-templates.js';

export type PublicMailOutcome = 'sent' | 'skipped-missing' | 'skipped-expired' | 'skipped-verified';

export interface PublicMailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface PublicMailDeps {
  prisma: Pick<PrismaClient, 'publicAuthMail'>;
  sendMail: (message: PublicMailMessage) => Promise<unknown>;
  siteUrl: string;
  from: string;
  logger: Logger;
  now?: () => Date;
}

/**
 * Reloads the outbox row, checks it is still worth sending, sends, then deletes it.
 * Logs ids and outcome only: never the token, link, address or body.
 */
export async function sendPublicMail(deps: PublicMailDeps, mailId: string, jobId?: string): Promise<PublicMailOutcome> {
  const { prisma, logger } = deps;
  const mail = await prisma.publicAuthMail.findUnique({ where: { id: mailId }, include: { user: true } });
  const done = (outcome: PublicMailOutcome, kind?: string): PublicMailOutcome => {
    logger.info({ jobId, mailId, kind, outcome }, 'public mail processed');
    return outcome;
  };
  if (!mail) return done('skipped-missing');

  const now = (deps.now ?? (() => new Date()))();
  if (mail.expiresAt <= now) {
    await prisma.publicAuthMail.deleteMany({ where: { id: mail.id } });
    return done('skipped-expired', mail.kind);
  }
  if (mail.kind === 'VERIFY_EMAIL' && mail.user.emailVerified) {
    await prisma.publicAuthMail.deleteMany({ where: { id: mail.id } });
    return done('skipped-verified', mail.kind);
  }

  const locale: PublicMailLocale = mail.locale === 'en' ? 'en' : 'vi';
  const link = buildPublicMailLink(deps.siteUrl, locale, mail.kind, mail.token);
  const rendered = renderPublicMail(mail.kind, locale, link);
  try {
    await deps.sendMail({ from: deps.from, to: mail.user.email, ...rendered });
  } catch (error) {
    // SMTP errors often quote the recipient; BullMQ keeps failedReason/stack for days and bull-board shows it.
    const { code } = safeErrorSummary(error);
    throw Object.assign(new Error(code ? `public mail send failed (${code})` : 'public mail send failed'), { code });
  }
  // At-least-once: a crash between send and delete may resend once.
  await prisma.publicAuthMail.deleteMany({ where: { id: mail.id } });
  return done('sent', mail.kind);
}
