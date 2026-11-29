import { createTransport, type Transporter } from 'nodemailer';
import type { WorkerEnv } from '../worker-env.js';

export type PublicMailTransport = Transporter;

type SmtpEnv = Pick<WorkerEnv, 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_SECURE' | 'SMTP_USER' | 'SMTP_PASSWORD'>;

/** SMTP transport with nodemailer logging off so message bodies and tokens never reach logs. */
export function createPublicMailTransport(env: SmtpEnv): PublicMailTransport {
  return createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } : undefined,
    logger: false,
    debug: false,
  });
}
