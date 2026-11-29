import { randomUUID } from 'node:crypto';
import type { Prisma } from '@kamito/db';
import { PUBLIC_AUTH_SEGMENT, PUBLIC_SESSION_COOKIE, QueueName, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER, type PublicAuthLocale } from '@kamito/shared';
import { Queue } from 'bullmq';
import { AuthTestKit, randomIp } from './auth-test-kit.js';

export const PUBLIC_AUTH_BASE = `/api/v1/${PUBLIC_AUTH_SEGMENT}`;
export const PASSWORD = 'Correct-Horse-9';
const MAIL_POLL_MS = 4_000;

export interface PostOptions {
  ip?: string | null;
  cookie?: string;
  secret?: string | null;
}

type Kind = 'VERIFY_EMAIL' | 'RESET_PASSWORD';
type StoredSetting = { value: Prisma.JsonValue; updatedById: string | null } | null;

/** Wraps the shared admin test app and drives the public-auth routes as the client's server would. */
export class PublicAuthKit {
  readonly tag = randomUUID().slice(0, 8);
  readonly emails = new Set<string>();
  private readonly settings = new Map<string, StoredSetting>();
  private readonly mailIds = new Set<string>();
  private counter = 0;

  private constructor(readonly kit: AuthTestKit) {}

  static async start(): Promise<PublicAuthKit> {
    return new PublicAuthKit(await AuthTestKit.start());
  }

  get prisma() { return this.kit.prisma; }

  email(label = 'u'): string {
    const email = `pa-${this.tag}-${label}${this.counter++}@test.kamito.local`;
    this.emails.add(email);
    return email;
  }

  post(path: string, body: object = {}, options: PostOptions = {}) {
    return this.send('post', path, options).send(body);
  }

  patch(path: string, body: object, options: PostOptions = {}) {
    return this.send('patch', path, options).send(body);
  }

  get(path: string, options: PostOptions = {}) {
    return this.send('get', path, options);
  }

  private send(method: 'get' | 'post' | 'patch', path: string, { ip = randomIp(), cookie, secret = process.env.SSR_INTERNAL_SECRET! }: PostOptions) {
    let req = this.kit.http[method](`${PUBLIC_AUTH_BASE}/${path}`);
    if (secret !== null) req = req.set(SSR_SECRET_HEADER, secret);
    if (ip !== null) req = req.set(VERIFIED_CLIENT_IP_HEADER, ip);
    return cookie ? req.set('Cookie', cookie) : req;
  }

  signUpBody(email: string, locale: PublicAuthLocale = 'vi', extra: object = {}) {
    return { name: 'Spectator One', email, password: PASSWORD, locale, acceptPrivacy: true, ...extra };
  }

  /** Waits for the fire-and-forget outbox row; the token in it is the real one the worker would mail. */
  async latestMail(email: string, kind: Kind, afterCount = 0) {
    const deadline = Date.now() + MAIL_POLL_MS;
    for (;;) {
      const rows = await this.prisma.publicAuthMail.findMany({ where: { kind, user: { email } }, orderBy: { createdAt: 'asc' } });
      if (rows.length > afterCount) {
        rows.forEach((row) => this.mailIds.add(row.id));
        return rows[rows.length - 1]!;
      }
      if (Date.now() > deadline) throw new Error(`no ${kind} mail row for ${email}`);
      await sleep(50);
    }
  }

  mailCount(email: string, kind?: Kind): Promise<number> {
    return this.prisma.publicAuthMail.count({ where: { user: { email }, ...(kind ? { kind } : {}) } });
  }

  /** Proves "no mail" by waiting past the async enqueue; call after the request under test has returned. */
  async settle(): Promise<void> {
    await sleep(700);
  }

  async createVerifiedUser(label = 'v', locale: PublicAuthLocale = 'vi') {
    const email = this.email(label);
    await this.post('sign-up', this.signUpBody(email, locale)).expect(202);
    const mail = await this.latestMail(email, 'VERIFY_EMAIL');
    const verified = await this.post('verify-email', { token: mail.token }).expect(200);
    return { email, password: PASSWORD, cookie: cookieFrom(verified.headers['set-cookie']), id: verified.body.data.id as string };
  }

  async setSetting(key: string, value: Prisma.InputJsonValue): Promise<void> {
    if (!this.settings.has(key)) {
      this.settings.set(key, await this.prisma.appSetting.findUnique({ where: { key }, select: { value: true, updatedById: true } }));
    }
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }

  async close(): Promise<void> {
    const { prisma } = this;
    const users = await prisma.publicUser.findMany({ where: { email: { in: [...this.emails] } }, select: { id: true } });
    const userIds = users.map((user) => user.id);
    (await prisma.publicAuthMail.findMany({ where: { userId: { in: userIds } }, select: { id: true } })).forEach((row) => this.mailIds.add(row.id));
    await this.removeQueuedJobs();
    await prisma.publicVerification.deleteMany({ where: { OR: [{ value: { in: userIds } }, { identifier: { in: [...this.emails] } }] } });
    await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    for (const [key, before] of this.settings) {
      if (!before) await prisma.appSetting.deleteMany({ where: { key } });
      else await prisma.appSetting.update({ where: { key }, data: { value: before.value as Prisma.InputJsonValue } });
    }
    await this.kit.close();
  }

  private async removeQueuedJobs(): Promise<void> {
    const queue = new Queue(QueueName.PublicMail, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    try {
      for (const id of this.mailIds) await queue.remove(`pmail-${id}`).catch(() => undefined);
    } finally {
      await queue.close();
    }
  }
}

export function cookieFrom(setCookie: string | string[] | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = list.find((value) => value.startsWith(`${PUBLIC_SESSION_COOKIE}=`));
  if (!cookie) throw new Error('no public session cookie in response');
  return cookie.split(';')[0]!;
}

export const hasSessionCookie = (setCookie: string | string[] | undefined): boolean =>
  (Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : []).some((value) => value.startsWith(`${PUBLIC_SESSION_COOKIE}=`) && !value.startsWith(`${PUBLIC_SESSION_COOKIE}=;`));

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
