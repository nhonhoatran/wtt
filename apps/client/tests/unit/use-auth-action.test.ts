import { redirect } from 'next/navigation';
import { describe, expect, it, vi } from 'vitest';
import type { AuthAction, AuthActionState } from '../../src/lib/public-auth/auth-action-state';

// Capture the wrapped action instead of rendering: useActionState only needs to hand it back.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useActionState: (action: unknown) => [null, action],
}));

const copy = { common: { error: 'generic error' } } as never;
const idle = { status: 'idle' } as AuthActionState;

async function wrapped(action: AuthAction) {
  const { useAuthAction } = await import('../../src/components/auth/use-auth-action');
  const [, safe] = useAuthAction(action, copy) as unknown as [unknown, AuthAction];
  return safe;
}

describe('useAuthAction', () => {
  it('returns the action state on success', async () => {
    const ok = { status: 'success' } as AuthActionState;
    expect(await (await wrapped(async () => ok))(idle, new FormData())).toBe(ok);
  });

  it('maps an ordinary failure to the generic error message', async () => {
    const safe = await wrapped(async () => { throw new Error('boom'); });
    expect(await safe(idle, new FormData())).toEqual({ status: 'error', message: 'generic error' });
  });

  it('rethrows redirect errors so navigation continues instead of showing an error', async () => {
    const safe = await wrapped(async () => redirect('/en/account'));
    await expect(safe(idle, new FormData())).rejects.toMatchObject({ digest: expect.stringContaining('NEXT_REDIRECT') });
  });
});
