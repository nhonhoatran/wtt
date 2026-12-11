import type { StaffSession, StaffUser } from './contracts';
import { StaffError, staffRequest } from './staff-api';

export type SessionMode = 'restoring' | 'signed-out' | 'password' | 'ready' | 'offline' | 'blocked';
export interface SessionState { mode: SessionMode; session: StaffSession | null; busy: boolean; error: string | null }
export interface TokenStorage {
  read(): Promise<string | null>;
  write(token: string): Promise<void>;
  clear(): Promise<void>;
}
type Requester = typeof staffRequest;
// Transport shape only; the server verifies the signature and resolves the live session.
function validToken(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1024) return false;
  try { return /^[A-Za-z0-9_-]{16,256}\.[A-Za-z0-9+/=_-]{20,128}$/.test(decodeURIComponent(value)); }
  catch { return false; }
}
function validSession(value: StaffSession): boolean {
  return Boolean(value && validToken(value.token) && value.user && typeof value.user.id === 'string'
    && typeof value.user.mustChangePassword === 'boolean' && Array.isArray(value.user.permissions));
}

/** Owns the account generation: no response or queued write may cross a sign-out/account change. */
export class StaffSessionController {
  private state: SessionState = { mode: 'restoring', session: null, busy: false, error: null };
  private listeners = new Set<() => void>();
  private requests = new Set<AbortController>();
  private generation = 0;
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private readonly storage: TokenStorage, private readonly send: Requester = staffRequest) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private update(next: Partial<SessionState>) {
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }
  private cancel() {
    this.generation++;
    for (const controller of this.requests) controller.abort();
    this.requests.clear();
  }
  private persist(work: () => Promise<void>) {
    const next = this.writes.then(work);
    this.writes = next.catch(() => undefined);
    return next;
  }
  private async call<T>(path: string, token: string | null, options: Parameters<Requester>[2] = {}): Promise<T> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    this.requests.add(controller);
    try { return await this.send<T>(path, token, { ...options, signal: controller.signal }); }
    finally { this.requests.delete(controller); options.signal?.removeEventListener('abort', abort); }
  }
  private accept(session: StaffSession) {
    const mode = session.user.mustChangePassword ? 'password'
      : session.user.permissions.includes('matches.list') && session.user.permissions.includes('matches.read') ? 'ready' : 'blocked';
    this.update({ session, mode, busy: false, error: mode === 'blocked' ? 'FORBIDDEN' : null });
  }
  isCurrent = (token: string) => this.state.mode === 'ready' && this.state.session?.token === token;
  suspend = () => {
    this.cancel();
    this.update({ mode: 'offline', busy: false, error: this.state.session ? 'SESSION_CHECK_REQUIRED' : null });
  };
  async restore() {
    this.cancel();
    const epoch = this.generation;
    this.update({ mode: 'restoring', busy: true, error: null });
    try {
      await this.writes;
      const token = this.state.session?.token ?? await this.storage.read();
      if (epoch !== this.generation) return;
      if (!token) { this.update({ mode: 'signed-out', session: null, busy: false }); return; }
      if (!validToken(token)) { await this.expire(); return; }
      const { data: user } = await this.call<{ data: StaffUser }>('/auth/me', token, { background: true });
      if (epoch === this.generation) this.accept({ token, user });
    } catch (error) {
      if (epoch !== this.generation) return;
      if (error instanceof StaffError && error.statusCode === 401) await this.expire();
      else this.update({ mode: 'offline', busy: false, error: error instanceof StaffError ? error.code : 'TOKEN_STORAGE_ERROR' });
    }
  }
  private async authenticate(path: string, body: unknown, token: string | null) {
    if (this.state.busy) return;
    this.cancel();
    const epoch = this.generation;
    this.update({ busy: true, error: null });
    try {
      const { data } = await this.call<{ data: StaffSession }>(path, token, { method: 'POST', body });
      if (epoch !== this.generation) return;
      if (!validSession(data)) throw new StaffError(502, 'INVALID_SESSION');
      await this.persist(async () => { if (epoch === this.generation) await this.storage.write(data.token); });
      if (epoch === this.generation) this.accept(data);
    } catch (error) {
      if (epoch === this.generation) {
        if (error instanceof StaffError && error.statusCode === 401 && token) await this.expire();
        else this.update({ busy: false, error: error instanceof StaffError ? error.code : 'TOKEN_STORAGE_ERROR' });
      }
    }
  }
  signIn = (email: string, password: string) => this.authenticate('/auth/sign-in', { email: email.trim(), password }, null);
  changePassword = (currentPassword: string, newPassword: string) =>
    this.authenticate('/auth/change-password', { currentPassword, newPassword }, this.state.session?.token ?? null);
  private async expire() {
    this.cancel();
    this.update({ mode: 'signed-out', session: null, busy: false, error: 'SESSION_EXPIRED' });
    try { await this.persist(() => this.storage.clear()); }
    catch { this.update({ mode: 'blocked', error: 'TOKEN_STORAGE_ERROR' }); }
  }
  async signOut() {
    const token = this.state.session?.token;
    this.cancel();
    const epoch = this.generation;
    this.update({ mode: 'signed-out', session: null, busy: true, error: null });
    try {
      await this.persist(() => this.storage.clear());
      if (token) await this.call('/auth/sign-out', token, { method: 'POST', body: {} });
    } catch (error) {
      if (epoch === this.generation) this.update({ mode: error instanceof StaffError ? 'signed-out' : 'blocked',
        error: error instanceof StaffError ? 'SIGN_OUT_LOCAL_ONLY' : 'TOKEN_STORAGE_ERROR' });
    } finally { if (epoch === this.generation) this.update({ busy: false }); }
  }
  async request<T>(path: string, options: Parameters<Requester>[2] = {}): Promise<T> {
    const token = this.state.session?.token;
    if (!token || !this.isCurrent(token)) throw new StaffError(401, 'SESSION_CHECK_REQUIRED');
    const epoch = this.generation;
    try {
      const value = await this.call<T>(path, token, options);
      if (epoch !== this.generation) throw new DOMException('Session changed', 'AbortError');
      return value;
    } catch (error) {
      if (epoch === this.generation && error instanceof StaffError) {
        if (error.statusCode === 401) await this.expire();
        else if (error.code === 'PASSWORD_CHANGE_REQUIRED') {
          this.cancel();
          this.update({ mode: 'password', session: { token, user: { ...this.state.session!.user, mustChangePassword: true } } });
        }
      }
      throw error;
    }
  }
}
