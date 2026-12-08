import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';

const API = '/api/v1/admin';

describe('player identity without encryption keys (feature inert)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let playerId: string;
  const saved = { enc: process.env.PLAYER_IDENTITY_ENC_KEYS, hmac: process.env.PLAYER_IDENTITY_HMAC_KEY };

  beforeAll(async () => {
    delete process.env.PLAYER_IDENTITY_ENC_KEYS;
    delete process.env.PLAYER_IDENTITY_HMAC_KEY;
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(user);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: user.password }).expect(200);
    const res = await kit.write('post', `${API}/players`, admin, { fullName: `Inert ${randomBytes(3).toString('hex')}`, gender: 'FEMALE', birthYear: 2000 }).expect(201);
    playerId = res.body.data.id;
  }, 60_000);

  afterAll(async () => {
    if (kit) {
      await kit.prisma.auditLog.deleteMany({ where: { entityId: playerId } });
      await kit.prisma.player.deleteMany({ where: { id: playerId } });
      await kit.close();
    }
    if (saved.enc !== undefined) process.env.PLAYER_IDENTITY_ENC_KEYS = saved.enc;
    if (saved.hmac !== undefined) process.env.PLAYER_IDENTITY_HMAC_KEY = saved.hmac;
  });

  it('answers 503 IDENTITY_NOT_CONFIGURED for set and reveal, but still lets staff clear', async () => {
    const set = await kit.write('put', `${API}/players/${playerId}/identity`, admin, { cccd: '001099123456' }).expect(503);
    expect(set.body.error.code).toBe('IDENTITY_NOT_CONFIGURED');
    const reveal = await kit.write('post', `${API}/players/${playerId}/identity/reveal`, admin).expect(503);
    expect(reveal.body.error.code).toBe('IDENTITY_NOT_CONFIGURED');
    await kit.write('put', `${API}/players/${playerId}/identity`, admin, { cccd: null }).expect(200);
    expect((await kit.get(`${API}/players/${playerId}`, admin).expect(200)).body.data.identity).toBeNull();
  });

  it('refuses a half-configured key set at boot', async () => {
    const { loadApiEnv } = await import('../src/common/config/app-config.module.js');
    const env = { ...process.env, PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(32).toString('base64')}` };
    expect(() => loadApiEnv(env)).toThrow();
    expect(() => loadApiEnv({ ...process.env })).not.toThrow();
  });
});
