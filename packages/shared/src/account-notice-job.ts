export const ACCOUNT_NOTICE_JOB = 'send-account-notice';

export type AccountNoticeKind = 'CLAIM' | 'REGISTRATION';

/** Id-only payload: the worker re-reads the decided row, so Redis and bull-board never see names or notes. */
export interface AccountNoticeJob {
  kind: AccountNoticeKind;
  id: string;
}

const ATTEMPTS = 5;
const BACKOFF_MS = 10_000;
const FAILED_KEPT_SECONDS = 604_800;

export const accountNoticeJobOptions = (kind: AccountNoticeKind, id: string) => ({
  jobId: `pnotice-${kind.toLowerCase()}-${id}`,
  attempts: ATTEMPTS,
  backoff: { type: 'exponential' as const, delay: BACKOFF_MS },
  removeOnComplete: true as const,
  removeOnFail: { age: FAILED_KEPT_SECONDS },
});

/** Repeatable job on the public-mail queue: re-queues decision mails whose row still has `notifiedAt IS NULL`. */
export const ACCOUNT_NOTICE_REDRIVE_JOB = 'account-notice-redrive';
