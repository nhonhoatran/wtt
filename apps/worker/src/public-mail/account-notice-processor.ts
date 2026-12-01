import type { PrismaClient } from '@kamito/db';
import { safeErrorSummary, type AccountNoticeJob } from '@kamito/shared';
import { renderAccountNotice, type NoticeSelector } from './account-notice-templates.js';
import type { PublicMailDeps } from './public-mail-processor.js';
import type { PublicMailLocale } from './public-mail-templates.js';

export type AccountNoticeOutcome =
  | 'sent' | 'skipped-missing' | 'skipped-stale' | 'skipped-already-sent' | 'skipped-unverified';

export type AccountNoticeDeps = Omit<PublicMailDeps, 'prisma'> & {
  prisma: Pick<PrismaClient, 'playerClaim' | 'registration'>;
};

interface LoadedNotice {
  status: string;
  cancelReason?: string | null;
  paidAt?: Date | null;
  refundedAt?: Date | null;
  locale: string;
  decisionNote: string | null;
  notifiedAt: Date | null;
  recipient: { email: string; emailVerified: boolean };
  eventName?: string;
  subEventName?: string;
}

const recipientSelect = { email: true, emailVerified: true } as const;

/** Explicit selects: proposed name / gender / birth date / club and linked players are never read. */
async function loadNotice(prisma: AccountNoticeDeps['prisma'], job: AccountNoticeJob): Promise<LoadedNotice | null> {
  if (job.kind === 'CLAIM') {
    const claim = await prisma.playerClaim.findUnique({
      where: { id: job.id },
      select: { status: true, locale: true, decisionNote: true, notifiedAt: true, publicUser: { select: recipientSelect } },
    });
    return claim && { ...claim, recipient: claim.publicUser };
  }
  const registration = await prisma.registration.findUnique({
    where: { id: job.id },
    select: {
      status: true, cancelReason: true, paidAt: true, refundedAt: true, locale: true, decisionNote: true, notifiedAt: true,
      registrant: { select: recipientSelect },
      subEvent: { select: { code: true, name: true, nameEn: true, event: { select: { name: true, nameEn: true } } } },
    },
  });
  if (!registration) return null;
  const en = registration.locale === 'en';
  const { subEvent } = registration;
  return {
    ...registration,
    recipient: registration.registrant,
    eventName: (en ? subEvent.event.nameEn : null) ?? subEvent.event.name,
    subEventName: (en ? subEvent.nameEn : null) ?? subEvent.name ?? subEvent.code,
  };
}

function noticeSelector(kind: AccountNoticeJob['kind'], notice: LoadedNotice): NoticeSelector | null {
  if (notice.status === 'APPROVED' || notice.status === 'REJECTED') return { kind, status: notice.status };
  return kind === 'REGISTRATION' && notice.status === 'CANCELLED' && notice.cancelReason === 'PAYMENT_EXPIRED' ? { kind, status: 'EXPIRED' } : null;
}

/**
 * Reloads the decided claim/registration (the row is the outbox), sends the generic decision mail, sets notifiedAt.
 * Logs ids and outcome only: never the address, note or body.
 */
export async function sendAccountNotice(deps: AccountNoticeDeps, job: AccountNoticeJob, jobId?: string): Promise<AccountNoticeOutcome> {
  const { prisma, logger } = deps;
  const done = (outcome: AccountNoticeOutcome): AccountNoticeOutcome => {
    logger.info({ jobId, kind: job.kind, id: job.id, outcome }, 'account notice processed');
    return outcome;
  };

  const notice = await loadNotice(prisma, job);
  if (!notice) return done('skipped-missing');
  // A visitor's own cancel (cancelReason REGISTRANT) is never mailed; only an automatic payment expiry is.
  const selector = noticeSelector(job.kind, notice);
  if (!selector) return done('skipped-stale');
  if (notice.notifiedAt) return done('skipped-already-sent');
  if (!notice.recipient.emailVerified) return done('skipped-unverified');

  const locale: PublicMailLocale = notice.locale === 'en' ? 'en' : 'vi';
  const rendered = renderAccountNotice(selector, locale, {
    link: `${deps.siteUrl.replace(/\/+$/, '')}/${locale}/account`,
    eventName: notice.eventName,
    subEventName: notice.subEventName,
    note: notice.decisionNote,
    // Paid and not yet refunded: a late redriven mail must not promise a refund BTC already made.
    refund: notice.paidAt != null && notice.refundedAt == null,
  });
  try {
    await deps.sendMail({ from: deps.from, to: notice.recipient.email, ...rendered });
  } catch (error) {
    // SMTP errors often quote the recipient; BullMQ keeps failedReason/stack for days and bull-board shows it.
    const { code } = safeErrorSummary(error);
    throw Object.assign(new Error(code ? `account notice send failed (${code})` : 'account notice send failed'), { code });
  }
  // At-least-once: a crash between send and this update may resend once.
  const data = { notifiedAt: (deps.now ?? (() => new Date()))() };
  const where = { id: job.id, notifiedAt: null };
  if (job.kind === 'CLAIM') await prisma.playerClaim.updateMany({ where, data });
  else await prisma.registration.updateMany({ where, data });
  return done('sent');
}
