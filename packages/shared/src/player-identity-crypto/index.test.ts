import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cccdHash, decryptCccd, encryptCccd, parseIdentityKeys, playerIdentityEnvShape, refinePlayerIdentityEnv } from './index.js';

const k1 = randomBytes(32).toString('base64');
const k2 = randomBytes(32).toString('base64');
const hm = randomBytes(32).toString('base64');
const keys1 = parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${k1}`, PLAYER_IDENTITY_HMAC_KEY: hm })!;

describe('parseIdentityKeys', () => {
  it('returns null when both are absent (feature inert)', () => {
    expect(parseIdentityKeys({})).toBeNull();
    expect(parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: ' ', PLAYER_IDENTITY_HMAC_KEY: '' })).toBeNull();
  });
  it('fails fast on a half-configured or malformed setup', () => {
    expect(() => parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${k1}` })).toThrow();
    expect(() => parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: 'abc', PLAYER_IDENTITY_HMAC_KEY: hm })).toThrow();
    expect(() => parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(16).toString('base64')}`, PLAYER_IDENTITY_HMAC_KEY: hm })).toThrow();
    expect(() => parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${k1},1:${k2}`, PLAYER_IDENTITY_HMAC_KEY: hm })).toThrow();
  });
});

describe('encrypt/decrypt', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptCccd('001099123456', 'p1', keys1);
    const b = encryptCccd('001099123456', 'p1', keys1);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
    expect(decryptCccd({ cccdCiphertext: a.ciphertext, cccdKeyVersion: a.keyVersion }, 'p1', keys1)).toBe('001099123456');
    expect(a.ciphertext.includes(Buffer.from('001099123456'))).toBe(false);
  });
  it('throws on wrong AAD or tampered bytes', () => {
    const e = encryptCccd('001099123456', 'p1', keys1);
    const row = { cccdCiphertext: e.ciphertext, cccdKeyVersion: 1 };
    expect(() => decryptCccd(row, 'p2', keys1)).toThrow();
    const tampered = Buffer.from(e.ciphertext);
    tampered[14] ^= 0xff; // inside the tag
    expect(() => decryptCccd({ ...row, cccdCiphertext: tampered }, 'p1', keys1)).toThrow();
    const tamperedBody = Buffer.from(e.ciphertext);
    tamperedBody[tamperedBody.length - 1] ^= 0x01;
    expect(() => decryptCccd({ ...row, cccdCiphertext: tamperedBody }, 'p1', keys1)).toThrow();
  });
  it('decrypts a v1 row after v2 is added and encrypts new rows with v2', () => {
    const old = encryptCccd('001099123456', 'p1', keys1);
    const keys12 = parseIdentityKeys({ PLAYER_IDENTITY_ENC_KEYS: `1:${k1},2:${k2}`, PLAYER_IDENTITY_HMAC_KEY: hm })!;
    expect(decryptCccd({ cccdCiphertext: old.ciphertext, cccdKeyVersion: 1 }, 'p1', keys12)).toBe('001099123456');
    const fresh = encryptCccd('001099123456', 'p1', keys12);
    expect(fresh.keyVersion).toBe(2);
    expect(() => decryptCccd({ cccdCiphertext: fresh.ciphertext, cccdKeyVersion: 3 }, 'p1', keys12)).toThrow();
  });
});

describe('cccdHash', () => {
  it('is stable, key-dependent and hex', () => {
    expect(cccdHash('001099123456', keys1.hmacKey)).toBe(cccdHash('001099123456', keys1.hmacKey));
    expect(cccdHash('001099123456', keys1.hmacKey)).toMatch(/^[0-9a-f]{64}$/);
    expect(cccdHash('001099123456', keys1.hmacKey)).not.toBe(cccdHash('001099123457', keys1.hmacKey));
    expect(cccdHash('001099123456', randomBytes(32))).not.toBe(cccdHash('001099123456', keys1.hmacKey));
  });
});

describe('refinePlayerIdentityEnv', () => {
  const schema = z.object(playerIdentityEnvShape).superRefine(refinePlayerIdentityEnv);
  it('accepts absent and valid, rejects malformed without echoing the value', () => {
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ PLAYER_IDENTITY_ENC_KEYS: `1:${k1}`, PLAYER_IDENTITY_HMAC_KEY: hm }).success).toBe(true);
    const bad = schema.safeParse({ PLAYER_IDENTITY_ENC_KEYS: '1:c2VjcmV0LXNob3J0', PLAYER_IDENTITY_HMAC_KEY: hm });
    expect(bad.success).toBe(false);
    expect(JSON.stringify(bad.error?.issues)).not.toContain('c2VjcmV0LXNob3J0');
  });
});
