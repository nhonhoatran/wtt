import { describe, expect, it } from 'vitest';
import { lookupPlayersAction } from '../../src/lib/public-account/player-lookup-action';

describe('lookupPlayersAction input guard', () => {
  // A server action argument arrives from the network: any shape can be sent.
  it.each([null, undefined, 'text', 42, []])('answers %j with a hint instead of throwing', async (input) => {
    const result = await lookupPlayersAction(input as never);
    expect(result.ok).toBe(false);
  });

  it('rejects an object without a valid query', async () => {
    const result = await lookupPlayersAction({ locale: 'xx', q: 1, purpose: 'claim' } as never);
    expect(result.ok).toBe(false);
  });
});
