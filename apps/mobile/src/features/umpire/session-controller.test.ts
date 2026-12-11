import { describe, expect, it, vi } from 'vitest';
import type { StaffSession, StaffUser } from './contracts';
import { deferred } from './queue/test-support';
import { StaffSessionController } from './session-controller';
import { StaffError, type staffRequest } from './staff-api';

const token = (id = 'a') => `${id.repeat(32)}.${'s'.repeat(43)}`;
const user = (id = 'a', change: Partial<StaffUser> = {}): StaffUser => ({
  id, name: `Umpire ${id}`, email: `${id}@test.example`, role: 'UMPIRE', mustChangePassword: false,
  permissions: ['matches.list', 'matches.read', 'matches.confirm'], ...change,
});
const session = (id = 'a', change: Partial<StaffUser> = {}): StaffSession => ({ token: token(id), user: user(id, change) });
function setup(initial: string | null = null) {
  let stored = initial;
  const storage = {
    read: vi.fn(async () => stored), write: vi.fn(async (value: string) => { stored = value; }),
    clear: vi.fn(async () => { stored = null; }),
  };
  const send = vi.fn<typeof staffRequest>().mockResolvedValue({ data: user() });
  const request: typeof staffRequest = async <T>(...args: Parameters<typeof staffRequest>): Promise<T> => await send(...args) as T;
  const controller = new StaffSessionController(storage, request);
  return { controller, storage, send, stored: () => stored };
}
async function ready() { const t = setup(token()); await t.controller.restore(); return t; }

describe('native staff session lifecycle', () => {
  it('restores only after checking the stored signed bearer against the current user endpoint', async () => {
    const t = setup(token());
    const pending = deferred<unknown>(); t.send.mockReturnValueOnce(pending.promise);
    const restoring = t.controller.restore();
    await vi.waitFor(() => expect(t.send).toHaveBeenCalledTimes(1));
    expect(t.controller.isCurrent(token())).toBe(false);
    expect(t.send).toHaveBeenCalledWith('/auth/me', token(), expect.objectContaining({ background: true }));
    pending.resolve({ data: user() }); await restoring;
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'ready', session: session(), busy: false });
    expect(t.storage.write).not.toHaveBeenCalled();
  });
  it('keeps a failed server restore offline and retains its token for explicit retry', async () => {
    const t = setup(token()); t.send.mockRejectedValueOnce(new StaffError(0, 'NETWORK'));
    await t.controller.restore();
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'offline', busy: false, error: 'NETWORK' });
    expect(t.controller.isCurrent(token())).toBe(false); expect(t.stored()).toBe(token());
    await t.controller.restore(); expect(t.controller.getSnapshot().mode).toBe('ready');
  });
  it('never enables requests when secure token storage could not be read or written', async () => {
    const t = setup(); t.storage.read.mockRejectedValueOnce(new Error('keychain locked'));
    await t.controller.restore();
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'offline', error: 'TOKEN_STORAGE_ERROR' });
    expect(t.send).not.toHaveBeenCalled();
    await t.controller.restore(); t.send.mockResolvedValueOnce({ data: session() });
    t.storage.write.mockRejectedValueOnce(new Error('keychain full')); await t.controller.signIn('a@test.example', 'input');
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'signed-out', session: null, error: 'TOKEN_STORAGE_ERROR' });
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ code: 'SESSION_CHECK_REQUIRED' });
  });
  it('persists only the returned signed session value and never either password', async () => {
    const t = setup(); await t.controller.restore(); t.send.mockResolvedValueOnce({ data: session() });
    await t.controller.signIn(' a@test.example ', 'request-only-password');
    expect(t.send).toHaveBeenCalledWith('/auth/sign-in', null, expect.objectContaining({ method: 'POST',
      body: { email: 'a@test.example', password: 'request-only-password' } }));
    expect(t.storage.write.mock.calls).toEqual([[token()]]);
    expect(t.controller.getSnapshot().session).toEqual(session());
  });
  it.each(['', 'unsigned-database-token', 'session=ambient'])('rejects an invalid returned token before persisting: %s', async (value) => {
    const t = setup(); await t.controller.restore(); t.send.mockResolvedValueOnce({ data: { ...session(), token: value } });
    await t.controller.signIn('a@test.example', 'input');
    expect(t.storage.write).not.toHaveBeenCalled(); expect(t.controller.getSnapshot().mode).not.toBe('ready');
  });
  it.each(['unsigned-database-token', 'session=ambient', `${token()}%zz`])('rejects a malformed stored token without calling the API: %s', async (value) => {
    const t = setup(value); await t.controller.restore();
    expect(t.send).not.toHaveBeenCalled(); expect(t.stored()).toBeNull();
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'signed-out', session: null, error: 'SESSION_EXPIRED' });
  });
  it('holds temporary-password sessions behind the password gate and rotates to the returned token', async () => {
    const t = setup(); await t.controller.restore();
    t.send.mockResolvedValueOnce({ data: session('a', { mustChangePassword: true }) });
    await t.controller.signIn('a@test.example', 'temporary');
    expect(t.controller.getSnapshot().mode).toBe('password');
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ code: 'SESSION_CHECK_REQUIRED' });
    t.send.mockResolvedValueOnce({ data: { ...session('a'), token: token('b') } });
    await t.controller.changePassword('temporary', 'replacement');
    expect(t.send).toHaveBeenLastCalledWith('/auth/change-password', token(), expect.objectContaining({
      body: { currentPassword: 'temporary', newPassword: 'replacement' }, method: 'POST' }));
    expect(t.storage.write.mock.calls).toEqual([[token()], [token('b')]]);
    expect(t.controller.isCurrent(token())).toBe(false); expect(t.controller.isCurrent(token('b'))).toBe(true);
  });
  it('blocks an authenticated account without the assigned-match permissions', async () => {
    const t = setup(token()); t.send.mockResolvedValueOnce({ data: user('a', { permissions: [] }) });
    await t.controller.restore(); expect(t.controller.getSnapshot()).toMatchObject({ mode: 'blocked', error: 'FORBIDDEN' });
    expect(t.controller.isCurrent(token())).toBe(false);
  });
  it.each(['success', '401'])('does not accept a previous account late %s after another account signs in', async (outcome) => {
    const t = await ready(); const pending = deferred<unknown>(); t.send.mockReturnValueOnce(pending.promise);
    const request = t.controller.request('/umpire/matches');
    const rejected = expect(request).rejects.toBeDefined();
    const signal = t.send.mock.lastCall?.[2]?.signal;
    await t.controller.signOut(); expect(signal?.aborted).toBe(true);
    t.send.mockResolvedValueOnce({ data: session('b') }); await t.controller.signIn('b@test.example', 'second');
    if (outcome === '401') pending.reject(new StaffError(401, 'UNAUTHORIZED')); else pending.resolve({ data: 'old-account' });
    await rejected;
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'ready', session: session('b') });
    expect(t.stored()).toBe(token('b')); expect(t.storage.clear).toHaveBeenCalledTimes(1);
  });
  it('clears a token only after a pending old sign-in storage write has settled', async () => {
    const t = setup(); await t.controller.restore(); t.send.mockResolvedValueOnce({ data: session() });
    const arrived = deferred<void>(); const release = deferred<void>(); const write = t.storage.write.getMockImplementation()!;
    t.storage.write.mockImplementationOnce(async (value) => { arrived.resolve(); await release.promise; await write(value); });
    const signing = t.controller.signIn('a@test.example', 'input'); await arrived.promise;
    const leaving = t.controller.signOut(); expect(t.controller.getSnapshot().session).toBeNull();
    expect(t.storage.clear).not.toHaveBeenCalled(); release.resolve(); await Promise.all([signing, leaving]);
    expect(t.stored()).toBeNull(); expect(t.controller.getSnapshot()).toMatchObject({ mode: 'signed-out', session: null, busy: false });
  });
  it('ignores a late sign-in response after background suspension', async () => {
    const t = setup(); await t.controller.restore(); const pending = deferred<unknown>(); t.send.mockReturnValueOnce(pending.promise);
    const signing = t.controller.signIn('a@test.example', 'input'); const signal = t.send.mock.lastCall?.[2]?.signal;
    t.controller.suspend(); expect(signal?.aborted).toBe(true); pending.resolve({ data: session() }); await signing;
    expect(t.storage.write).not.toHaveBeenCalled(); expect(t.controller.getSnapshot()).toMatchObject({ mode: 'offline', session: null });
  });
  it('suspends and aborts an active request, then revalidates before allowing work in the foreground', async () => {
    const t = await ready(); const pending = deferred<unknown>(); t.send.mockReturnValueOnce(pending.promise);
    const request = t.controller.request('/umpire/matches'); const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    const signal = t.send.mock.lastCall?.[2]?.signal; t.controller.suspend();
    expect(signal?.aborted).toBe(true); expect(t.controller.isCurrent(token())).toBe(false);
    pending.resolve({ data: 'old-response' }); await rejected;
    await t.controller.restore(); expect(t.controller.getSnapshot().mode).toBe('ready');
    expect(t.send).toHaveBeenLastCalledWith('/auth/me', token(), expect.objectContaining({ background: true }));
  });
  it('clears a 401 session and stops all future requests until another sign-in', async () => {
    const t = await ready(); t.send.mockRejectedValueOnce(new StaffError(401, 'SESSION_IDLE_TIMEOUT'));
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ statusCode: 401 });
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'signed-out', session: null, error: 'SESSION_EXPIRED' });
    expect(t.stored()).toBeNull(); expect(t.storage.clear).toHaveBeenCalledTimes(1);
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ code: 'SESSION_CHECK_REQUIRED' });
    expect(t.send).toHaveBeenCalledTimes(2);
  });
  it('retains the signed token when the server requires a password change', async () => {
    const t = await ready(); t.send.mockRejectedValueOnce(new StaffError(403, 'PASSWORD_CHANGE_REQUIRED'));
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'password', session: session('a', { mustChangePassword: true }) });
    expect(t.stored()).toBe(token()); expect(t.storage.clear).not.toHaveBeenCalled(); expect(t.controller.isCurrent(token())).toBe(false);
  });
  it('continues local sign-out when server revocation cannot be confirmed', async () => {
    const t = await ready(); t.send.mockRejectedValueOnce(new StaffError(0, 'NETWORK'));
    await t.controller.signOut();
    expect(t.stored()).toBeNull();
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'signed-out', session: null, busy: false, error: 'SIGN_OUT_LOCAL_ONLY' });
  });
  it('blocks local work when clearing a persisted bearer fails', async () => {
    const t = await ready(); t.storage.clear.mockRejectedValueOnce(new Error('keychain unavailable'));
    await t.controller.signOut();
    expect(t.controller.getSnapshot()).toMatchObject({ mode: 'blocked', session: null, busy: false, error: 'TOKEN_STORAGE_ERROR' });
    expect(t.controller.isCurrent(token())).toBe(false);
    await expect(t.controller.request('/umpire/matches')).rejects.toMatchObject({ code: 'SESSION_CHECK_REQUIRED' });
  });
});
