import { QueueName } from './queue-names.js';

export const PUBLIC_MAIL_SEND_JOB = 'send-public-mail';

/** Id-only payload: the token lives in PublicAuthMail so Redis and bull-board never see it. */
export interface PublicMailJob {
  mailId: string;
}

/** Fail fast when Redis is down: the caller answers 503 instead of hanging. */
export const PUBLIC_MAIL_ENQUEUE_TIMEOUT_MS = 2_000;

const ATTEMPTS = 5;
const BACKOFF_MS = 10_000;
const FAILED_KEPT_SECONDS = 604_800;

export const publicMailJobOptions = (mailId: string) => ({
  jobId: `pmail-${mailId}`,
  attempts: ATTEMPTS,
  backoff: { type: 'exponential' as const, delay: BACKOFF_MS },
  removeOnComplete: true as const,
  removeOnFail: { age: FAILED_KEPT_SECONDS },
});

export const PUBLIC_MAIL_QUEUE = QueueName.PublicMail;
