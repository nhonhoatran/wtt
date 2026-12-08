// Node-only (node:crypto). Import via '@kamito/shared/player-identity-crypto'; never from browser code.
import { z } from 'zod';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;

export interface IdentityKeys {
  /** version -> 32-byte key. */
  enc: ReadonlyMap<number, Buffer>;
  currentVersion: number;
  hmacKey: Buffer;
}
export interface EncryptedCccd {
  ciphertext: Buffer;
  keyVersion: number;
}

function b64Key(value: string, label: string): Buffer {
  const buf = Buffer.from(value.trim(), 'base64');
  if (buf.length !== KEY_LEN) throw new Error(`${label} must be base64 of exactly 32 bytes`);
  return buf;
}

/** Parses `1:<b64>[,2:<b64>]`; the highest version encrypts, all decrypt. */
export function parseEncKeys(raw: string): { enc: Map<number, Buffer>; currentVersion: number } {
  const enc = new Map<number, Buffer>();
  for (const part of raw.split(',')) {
    const m = /^\s*(\d{1,6}):(.+)$/.exec(part);
    if (!m) throw new Error('PLAYER_IDENTITY_ENC_KEYS must look like "1:<base64>[,2:<base64>]"');
    const version = Number(m[1]);
    if (version < 1 || enc.has(version)) throw new Error('PLAYER_IDENTITY_ENC_KEYS has an invalid or duplicate version');
    enc.set(version, b64Key(m[2]!, `PLAYER_IDENTITY_ENC_KEYS v${version}`));
  }
  return { enc, currentVersion: Math.max(...enc.keys()) };
}

/** Both vars absent -> null (feature inert). Exactly one present or malformed -> throws (fail fast at boot). */
export function parseIdentityKeys(env: { PLAYER_IDENTITY_ENC_KEYS?: string; PLAYER_IDENTITY_HMAC_KEY?: string }): IdentityKeys | null {
  const encRaw = env.PLAYER_IDENTITY_ENC_KEYS?.trim();
  const hmacRaw = env.PLAYER_IDENTITY_HMAC_KEY?.trim();
  if (!encRaw && !hmacRaw) return null;
  if (!encRaw || !hmacRaw) throw new Error('PLAYER_IDENTITY_ENC_KEYS and PLAYER_IDENTITY_HMAC_KEY must be set together');
  const { enc, currentVersion } = parseEncKeys(encRaw);
  return { enc, currentVersion, hmacKey: b64Key(hmacRaw, 'PLAYER_IDENTITY_HMAC_KEY') };
}

/** AES-256-GCM; stored as iv(12) | tag(16) | ciphertext, AAD = playerId. */
export function encryptCccd(digits: string, playerId: string, keys: IdentityKeys): EncryptedCccd {
  const key = keys.enc.get(keys.currentVersion);
  if (!key) throw new Error('Current identity key missing');
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(playerId, 'utf8'));
  const body = Buffer.concat([cipher.update(digits, 'utf8'), cipher.final()]);
  return { ciphertext: Buffer.concat([iv, cipher.getAuthTag(), body]), keyVersion: keys.currentVersion };
}

/** Throws on wrong AAD, tampered bytes or an unknown key version. */
export function decryptCccd(row: { cccdCiphertext: Uint8Array; cccdKeyVersion: number }, playerId: string, keys: IdentityKeys): string {
  const key = keys.enc.get(row.cccdKeyVersion);
  if (!key) throw new Error(`Identity key version ${row.cccdKeyVersion} is not configured`);
  const buf = Buffer.from(row.cccdCiphertext);
  if (buf.length < IV_LEN + TAG_LEN + 1) throw new Error('Identity ciphertext is malformed');
  const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, IV_LEN));
  decipher.setAAD(Buffer.from(playerId, 'utf8'));
  decipher.setAuthTag(buf.subarray(IV_LEN, IV_LEN + TAG_LEN));
  return Buffer.concat([decipher.update(buf.subarray(IV_LEN + TAG_LEN)), decipher.final()]).toString('utf8');
}

/** HMAC-SHA256 hex of the normalized digits: stable duplicate-detection key. */
export function cccdHash(digits: string, hmacKey: Buffer): string {
  return createHmac('sha256', hmacKey).update(digits, 'utf8').digest('hex');
}

/** Short non-reversible fingerprint of a key for boot logs; never the key itself. */
export function keyFingerprint(key: Buffer): string {
  return createHmac('sha256', 'identity-key-fingerprint').update(key).digest('hex').slice(0, 8);
}

/** Optional env vars shared by the API and the worker; absent = identity feature inert. */
export const playerIdentityEnvShape = {
  PLAYER_IDENTITY_ENC_KEYS: z.string().optional(),
  PLAYER_IDENTITY_HMAC_KEY: z.string().optional(),
};

/** Fails the boot on a malformed or half-configured key set; the message never echoes key material. */
export function refinePlayerIdentityEnv(
  env: { PLAYER_IDENTITY_ENC_KEYS?: string | undefined; PLAYER_IDENTITY_HMAC_KEY?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  try {
    parseIdentityKeys(env);
  } catch (error) {
    ctx.addIssue({ code: 'custom', path: ['PLAYER_IDENTITY_ENC_KEYS'], message: (error as Error).message });
  }
}
