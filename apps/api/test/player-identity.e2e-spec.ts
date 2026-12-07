import { randomBytes, randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CCCD_LEAK_PATTERN, maskCccd, publicPlayerSlug } from '@kamito/shared';
import { decryptCccd, parseIdentityKeys } from '@kamito/shared/player-identity-crypto';
import { AuthTestKit } from './support/auth-test-kit.js';
import { PUBLIC, publicGet } from './support/public-api-kit.js';

const API = '/api/v1/admin';
const KEYS = { PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(32).toString('base64')}`, PLAYER_IDENTITY_HMAC_KEY: randomBytes(32).toString('base64') };
// Unique per run and per use: the hash column is unique across the whole table.
const digits = () => `${randomInt(1, 10)}${Array.from({ length: 11 }, () => randomInt(0, 10)).join('')}`;

describe('player identity / CCCD (real Postgres)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let freshAdmin: string;
  let operator: string;
  const tag = randomBytes(3).toString('hex').toUpperCase();
  const playerIds: string[] = [];
  const saved: Record<string, string | undefined> = {};

  const newPlayer = async (label: string) => {
    const res = await kit.write('post', `${API}/players`, admin, { fullName: `Căn cước ${label} ${tag}`, gender: 'MALE', birthYear: 2001 }).expect(201);
    playerIds.push(res.body.data.id);
    return res.body.data as { id: string; code: string };
  };
  const setCccd = (cookie: string, id: string, cccd: string | null) => kit.write('put', `${API}/players/${id}/identity`, cookie, { cccd });
  const reveal = (cookie: string, id: string) => kit.write('post', `${API}/players/${id}/identity/reveal`, cookie);

  beforeAll(async () => {
    for (const key of Object.keys(KEYS)) saved[key] = process.env[key];
    Object.assign(process.env, KEYS);
    kit = await AuthTestKit.start();
    const adminUser = await kit.createUser({ role: 'ADMIN' });
    admin = await kit.signIn(adminUser);
    await kit.write('post', '/api/v1/auth/step-up', admin, { password: adminUser.password }).expect(200);
    freshAdmin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
  }, 60_000);

  afterAll(async () => {
    if (kit) {
      await kit.prisma.player.updateMany({ where: { id: { in: playerIds } }, data: { mergedIntoId: null } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: playerIds } } });
      await kit.prisma.player.deleteMany({ where: { id: { in: playerIds } } });
      await kit.close();
    }
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('sets, shows masked, rejects duplicates, and clears', async () => {
    const [a, b] = [await newPlayer('A'), await newPlayer('B')];
    const one = digits();
    const spaced = `${one.slice(0, 3)} ${one.slice(3, 6)}.${one.slice(6, 9)}-${one.slice(9)}`;
    expect((await setCccd(admin, a.id, spaced).expect(200)).body.data.identity).toEqual({ masked: maskCccd(one.slice(-4)) });
    const dup = await setCccd(admin, b.id, one).expect(409);
    expect(dup.body.error).toMatchObject({ code: 'IDENTITY_DUPLICATE', playerCode: a.code });
    await setCccd(admin, b.id, '12345').expect(400);
    await setCccd(admin, a.id, one).expect(200); // same holder re-saving is fine

    const detail = await kit.get(`${API}/players/${a.id}`, admin).expect(200);
    expect(detail.body.data.identity).toEqual({ masked: maskCccd(one.slice(-4)) });
    expect(JSON.stringify(detail.body)).not.toMatch(CCCD_LEAK_PATTERN);
    const list = await kit.get(`${API}/players?pageSize=100&sort=createdAt:desc`, admin).expect(200);
    expect(list.body.data.find((row: { id: string }) => row.id === a.id).identity).toEqual({ masked: maskCccd(one.slice(-4)) });
    expect(JSON.stringify(list.body)).not.toMatch(CCCD_LEAK_PATTERN);

    await setCccd(admin, a.id, null).expect(200);
    expect((await kit.get(`${API}/players/${a.id}`, admin).expect(200)).body.data.identity).toBeNull();
    await setCccd(admin, b.id, one).expect(200); // number is free again
  });

  it('never sends an identity key to a RESULTS_OPERATOR and refuses their writes', async () => {
    const p = await newPlayer('Op');
    await setCccd(admin, p.id, digits()).expect(200);
    const detail = await kit.get(`${API}/players/${p.id}`, operator).expect(200);
    expect('identity' in detail.body.data).toBe(false);
    const list = await kit.get(`${API}/players?pageSize=100`, operator).expect(200);
    expect(list.body.data.every((row: object) => !('identity' in row))).toBe(true);
    await setCccd(operator, p.id, digits()).expect(403);
    await reveal(operator, p.id).expect(403);
  });

  it('reveals only with the permission AND a fresh step-up, audits without the value, and sets no-store', async () => {
    const p = await newPlayer('Reveal');
    const secret = digits();
    await setCccd(admin, p.id, secret).expect(200);
    const blocked = await reveal(freshAdmin, p.id).expect(403);
    expect(blocked.body.error.code).toBe('STEP_UP_REQUIRED');
    const ok = await reveal(admin, p.id).expect(200);
    expect(ok.body.data).toEqual({ cccd: secret });
    expect(ok.headers['cache-control']).toContain('no-store');
    await reveal(admin, (await newPlayer('Empty')).id).expect(404);

    const rows = await kit.prisma.auditLog.findMany({ where: { entityId: p.id } });
    expect(rows.map((row) => row.action).sort()).toEqual(['player.create', 'player.identity.reveal', 'player.identity.set']);
    for (const row of rows) expect(JSON.stringify([row.before, row.after])).not.toMatch(CCCD_LEAK_PATTERN);
    expect(JSON.stringify(rows)).not.toContain(secret);
  });

  it('keeps identity out of the public profile and stores only ciphertext', async () => {
    const p = await newPlayer('Public');
    const secret = digits();
    await setCccd(admin, p.id, secret).expect(200);
    await kit.prisma.player.update({ where: { id: p.id }, data: { isPublicProfile: true } });
    const body = (await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, `players/${publicPlayerSlug(p.id)}`).expect(200)).body;
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/identity|cccd/i);
    expect(text).not.toMatch(CCCD_LEAK_PATTERN);
    expect(PUBLIC).toContain('public');
    const row = await kit.prisma.playerIdentity.findUniqueOrThrow({ where: { playerId: p.id } });
    expect(Buffer.from(row.cccdCiphertext).includes(Buffer.from(secret))).toBe(false);
    expect(row.cccdLast4).toBe(secret.slice(-4));
  });

  it('refuses a merge of two different national IDs and re-encrypts a moved one with the target as AAD', async () => {
    const [target, source, other] = [await newPlayer('T'), await newPlayer('S'), await newPlayer('O')];
    await setCccd(admin, target.id, digits()).expect(200);
    await setCccd(admin, other.id, digits()).expect(200);
    const preview = await kit.get(`${API}/players/merge/preview?targetId=${target.id}&sourceId=${other.id}`, admin).expect(200);
    expect(preview.body.data.canMerge).toBe(false);
    expect(preview.body.data.conflicts[0]).toMatchObject({ code: 'IDENTITY_CONFLICT', message: 'Hai hồ sơ có CCCD khác nhau: không phải cùng một người' });
    const conflict = await kit.write('post', `${API}/players/merge`, admin, { targetId: target.id, sourceId: other.id, reason: 'Thử gộp hai người' }).expect(409);
    expect(conflict.body.error.code).toBe('MERGE_CONFLICT');

    const lone = await newPlayer('Lone');
    const moving = digits();
    await setCccd(admin, source.id, moving).expect(200);
    const ok = await kit.get(`${API}/players/merge/preview?targetId=${lone.id}&sourceId=${source.id}`, admin).expect(200);
    expect(ok.body.data).toMatchObject({ canMerge: true, identityMoves: true });
    await kit.write('post', `${API}/players/merge`, admin, { targetId: lone.id, sourceId: source.id, reason: 'Trùng hồ sơ' }).expect(200);
    expect(await kit.prisma.playerIdentity.count({ where: { playerId: source.id } })).toBe(0);
    const moved = await kit.prisma.playerIdentity.findUniqueOrThrow({ where: { playerId: lone.id } });
    const keys = parseIdentityKeys(KEYS)!;
    expect(decryptCccd(moved, lone.id, keys)).toBe(moving);
    expect(() => decryptCccd(moved, source.id, keys)).toThrow();
    expect((await reveal(admin, lone.id).expect(200)).body.data.cccd).toBe(moving);

    // A merged-away profile takes no national ID, neither set nor clear (checked under the player row lock).
    const set = await setCccd(admin, source.id, digits()).expect(409);
    expect(set.body.error.code).toBe('PLAYER_MERGED');
    await setCccd(admin, source.id, null).expect(409);
    expect(await kit.prisma.playerIdentity.count({ where: { playerId: source.id } })).toBe(0);
  });

  it('refuses sample and fake numbers such as 000000000000 or all-same digits', async () => {
    const p = await newPlayer('Fake');
    for (const fake of ['000000000000', '000123456789', '111111111111']) {
      const res = await setCccd(admin, p.id, fake).expect(400);
      expect(res.body.error.code).toBe('CCCD_INVALID');
    }
    expect(await kit.prisma.playerIdentity.count({ where: { playerId: p.id } })).toBe(0);
  });
});
