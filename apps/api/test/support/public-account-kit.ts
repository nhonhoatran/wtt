import { PUBLIC_ACCOUNT_SEGMENT, SSR_SECRET_HEADER, VERIFIED_CLIENT_IP_HEADER } from '@kamito/shared';
import { AuthTestKit, randomIp } from './auth-test-kit.js';
import { PublicAuthKit, type PostOptions } from './public-auth-kit.js';

export const PUBLIC_ACCOUNT_BASE = `/api/v1/${PUBLIC_ACCOUNT_SEGMENT}`;

export interface Visitor {
  id: string;
  email: string;
  cookie: string;
}

type Method = 'get' | 'post' | 'patch' | 'delete';

/**
 * Drives /public/account/* as the client's server would (SSR secret + verified IP + visitor cookie).
 * Staff cookies come from the same app so one spec can cover both sides of a flow.
 */
export class PublicAccountKit {
  private constructor(readonly auth: PublicAuthKit) {}

  static async start(): Promise<PublicAccountKit> {
    return new PublicAccountKit(await PublicAuthKit.start());
  }

  get prisma() { return this.auth.prisma; }

  get admin(): AuthTestKit { return this.auth.kit; }

  /** Verified, signed-in visitor; its rows are removed by `close()`. */
  async visitor(label = 'v'): Promise<Visitor> {
    const { id, email, cookie } = await this.auth.createVerifiedUser(label);
    return { id, email, cookie };
  }

  get(path: string, cookie?: string, options: PostOptions = {}) {
    return this.send('get', path, cookie, options);
  }

  post(path: string, body: object, cookie?: string, options: PostOptions = {}) {
    return this.send('post', path, cookie, options).send(body);
  }

  patch(path: string, body: object, cookie?: string, options: PostOptions = {}) {
    return this.send('patch', path, cookie, options).send(body);
  }

  delete(path: string, cookie?: string, options: PostOptions = {}) {
    return this.send('delete', path, cookie, options);
  }

  /** Staff session cookie for an ADMIN user created for this kit. */
  async adminCookie(): Promise<string> {
    return this.admin.signIn(await this.admin.createUser({ role: 'ADMIN' }));
  }

  /** Staff session cookie for a RESULTS_OPERATOR (no player or registration permissions). */
  async operatorCookie(): Promise<string> {
    return this.admin.signIn(await this.admin.createUser({ role: 'RESULTS_OPERATOR' }));
  }

  close(): Promise<void> {
    return this.auth.close();
  }

  private send(method: Method, path: string, cookie: string | undefined, { ip = randomIp(), secret = process.env.SSR_INTERNAL_SECRET! }: PostOptions) {
    let req = this.admin.http[method](`${PUBLIC_ACCOUNT_BASE}/${path}`);
    if (secret !== null) req = req.set(SSR_SECRET_HEADER, secret);
    if (ip !== null) req = req.set(VERIFIED_CLIENT_IP_HEADER, ip);
    return cookie ? req.set('Cookie', cookie) : req;
  }
}
