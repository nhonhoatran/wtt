import { parseIdentityKeys, type IdentityKeys } from '@kamito/shared/player-identity-crypto';
import type { ApiEnv } from '../../common/config/env-schema.js';

const cache = new WeakMap<object, IdentityKeys | null>();

/** Keys parsed once per env object; null when the owner has not configured national-ID encryption (feature inert). */
export function identityKeysOrNull(env: Pick<ApiEnv, 'PLAYER_IDENTITY_ENC_KEYS' | 'PLAYER_IDENTITY_HMAC_KEY'>): IdentityKeys | null {
  if (cache.has(env)) return cache.get(env) ?? null;
  const keys = parseIdentityKeys(env);
  cache.set(env, keys);
  return keys;
}
