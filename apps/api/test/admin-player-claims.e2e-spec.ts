import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_MAIL_QUEUE } from '@kamito/shared';
import { AccountNoticeEnqueueService } from '../src/modules/account-notices/account-notice-enqueue.service.js';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { seedPlayer } from './support/import-test-kit.js';
import { cleanupAccountLinks, createClaim, createNewProfileClaim } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

const BASE = '/api/v1/admin/player-claims';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const word = () => Array.from(randomUUID().replace(/[^0-9a-f]/g, '').slice(0, 8), (c) => LETTERS[parseInt(c, 16) % 26]).join('');

describe('admin player claims: inbox and approve / reject / revoke (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let fx: Fixtures;
  let admin: string;
  let operator: string;
  let mailQueue: Queue;
  const tag = word();
  const visitors: Visitor[] = [];
  const claimIds: string[] = [];
  const mine = async (label: string) => { const v = await kit.visitor(label); visitors.push(v); return v; };
  const player = async (name: string, extra: Parameters<typeof seedPlayer>[3] = {}) => {
    const row = await seedPlayer(kit.prisma, tag, name, extra);
    fx.playerIds.push(row.id);
    return row;
  };
  const claim = async (v: Visitor, playerId: string, status: 'PENDING' | 'APPROVED' = 'PENDING') => {
    const row = await createClaim(kit.prisma, { publicUserId: v.id, playerId, status });
    claimIds.push(row.id);
    return row;
  };
  const post = (path: string, body: object = {}, cookie = admin) => kit.admin.write('post', `${BASE}/${path}`, cookie, body);
  const list = (query: string) => kit.admin.get(`${BASE}?${query}`, admin);
  const noticeJob = (id: string) => mailQueue.getJob(`pnotice-claim-${id}`);

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    operator = await kit.operatorCookie();
    fx = await createEventFixtures(kit.admin, admin, ['MS']);
    mailQueue = new Queue(PUBLIC_MAIL_QUEUE, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    for (const id of claimIds) await (await noticeJob(id))?.remove().catch(() => undefined);
    await mailQueue.close();
    const ids = visitors.map((v) => v.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: claimIds } } });
    await cleanupAccountLinks(kit.prisma, { publicUserIds: ids });
    await cleanupFixtures(kit.admin, fx);
    await kit.close();
  }, 120_000);

  it('refuses a results operator (403) and anonymous callers (401) on every route', async () => {
    const id = randomUUID();
    for (const path of [`${id}/approve`, `${id}/reject`, `${id}/revoke`, `${id}/link`, `${id}/create-player`]) {
      await post(path, {}, operator).expect(403);
      await kit.admin.write('post', `${BASE}/${path}`, undefined, {}).expect(401);
    }
    await kit.admin.get(BASE, operator).expect(403);
    await kit.admin.get(`${BASE}/${id}/review`, operator).expect(403);
    await kit.admin.get(BASE).expect(401);
    await kit.admin.get(`${BASE}/${id}/review`).expect(401);
  });

  it('approves a pending claim without touching the Player, audits it and queues an id-only notice', async () => {
    const v = await mine('appr');
    const target = await player('Approve');
    const before = await kit.prisma.player.findUniqueOrThrow({ where: { id: target.id } });
    const row = await claim(v, target.id);

    const res = await post(`${row.id}/approve`, { note: '  Đã xác minh với BTC  ' }).expect(200);
    expect(res.body.data).toMatchObject({ id: row.id, status: 'APPROVED', note: 'Đã xác minh với BTC', kind: 'CLAIM_EXISTING' });
    expect(res.body.warnings).toBeUndefined();
    const stored = await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored).toMatchObject({ status: 'APPROVED', decisionNote: 'Đã xác minh với BTC' });
    expect(stored.reviewedById).toBeTruthy();
    expect(stored.reviewedAt).toBeInstanceOf(Date);
    expect(await kit.prisma.player.findUniqueOrThrow({ where: { id: target.id } })).toEqual(before);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: 'playerClaim.approve' } });
    expect(audit).toMatchObject({ entity: 'PlayerClaim', before: { status: 'PENDING' }, after: { status: 'APPROVED', kind: 'CLAIM_EXISTING', playerId: target.id } });
    expect((await noticeJob(row.id))?.data).toEqual({ kind: 'CLAIM', id: row.id });
  });

  it('enforces one approved claim per player until it is revoked, and revoke needs APPROVED', async () => {
    const [first, second] = [await mine('own1'), await mine('own2')];
    const target = await player('Shared');
    const a = await claim(first, target.id);
    const b = await claim(second, target.id);
    await post(`${a.id}/approve`).expect(200);
    const clash = await post(`${b.id}/approve`).expect(409);
    expect(clash.body.error.code).toBe('PLAYER_ALREADY_CLAIMED');
    expect((await post(`${b.id}/revoke`, { reason: 'Không có hiệu lực' }).expect(409)).body.error.code).toBe('CLAIM_NOT_APPROVED');
    await post(`${a.id}/revoke`, { reason: 'x' }).expect(422);
    const revoked = await post(`${a.id}/revoke`, { reason: 'Nhầm người' }).expect(200);
    expect(revoked.body.data.status).toBe('REVOKED');
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: a.id, action: 'playerClaim.revoke' } });
    expect(audit).toMatchObject({ reason: 'Nhầm người', before: { status: 'APPROVED' }, after: { status: 'REVOKED' } });
    expect(await noticeJob(a.id)).toMatchObject({ data: { kind: 'CLAIM', id: a.id } }); // from the approval only
    await post(`${b.id}/approve`).expect(200);
  });

  it('rejects wrong states, wrong kinds, bad notes and unavailable players', async () => {
    const v = await mine('state');
    const target = await player('State');
    const row = await claim(v, target.id);
    const note = await post(`${row.id}/reject`, { note: 'Sai thông tin' }).expect(200);
    expect(note.body.data).toMatchObject({ status: 'REJECTED', note: 'Sai thông tin' });
    expect((await post(`${row.id}/approve`).expect(409)).body.error.code).toBe('CLAIM_NOT_PENDING');
    expect((await post(`${row.id}/reject`).expect(409)).body.error.code).toBe('CLAIM_NOT_PENDING');
    await post(`${randomUUID()}/approve`).expect(404);

    const other = await claim(v, (await player('Control')).id);
    expect((await post(`${other.id}/reject`, { note: 'bad\u0007note' }).expect(422)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: other.id } })).status).toBe('PENDING');

    const newProfile = await createNewProfileClaim(kit.prisma, { publicUserId: v.id });
    claimIds.push(newProfile.id);
    expect((await post(`${newProfile.id}/approve`).expect(409)).body.error.code).toBe('CLAIM_KIND_MISMATCH');

    const mergedTarget = await player('Merged');
    await kit.prisma.player.update({ where: { id: mergedTarget.id }, data: { mergedIntoId: target.id } });
    const mergedClaim = await claim(await mine('mrg'), mergedTarget.id);
    expect((await post(`${mergedClaim.id}/approve`).expect(409)).body.error.code).toBe('PLAYER_UNAVAILABLE');
    const inactive = await player('Inactive');
    await kit.prisma.player.update({ where: { id: inactive.id }, data: { isActive: false } });
    const inactiveClaim = await claim(await mine('ina'), inactive.id);
    expect((await post(`${inactiveClaim.id}/approve`).expect(409)).body.error.code).toBe('PLAYER_UNAVAILABLE');
  });

  it('keeps the decision and warns when the notice cannot be queued', async () => {
    const service = kit.admin.app.get(AccountNoticeEnqueueService);
    const holder = service as unknown as { queue: Queue };
    const working = holder.queue;
    holder.queue = new Queue(PUBLIC_MAIL_QUEUE, { connection: { url: 'redis://127.0.0.1:1', enableOfflineQueue: false, maxRetriesPerRequest: 1, retryStrategy: () => null } });
    holder.queue.on('error', () => undefined);
    try {
      const v = await mine('warn');
      const row = await claim(v, (await player('Warn')).id);
      const res = await post(`${row.id}/approve`).expect(200);
      expect(res.body.warnings).toEqual(['ACCOUNT_NOTICE_DELAYED']);
      expect(res.body.data.status).toBe('APPROVED');
      expect(await noticeJob(row.id)).toBeFalsy();
    } finally {
      await holder.queue.close().catch(() => undefined);
      holder.queue = working;
    }
  });

  it('lists with filters, search and otherActiveClaims, and never carries a date of birth', async () => {
    const [a, b] = [await mine('lista'), await mine('listb')];
    const alias = word();
    const target = await player('Listed');
    await kit.prisma.player.update({ where: { id: target.id }, data: { publicDisplayName: `Alias ${alias}` } });
    const first = await claim(a, target.id);
    await claim(b, target.id);
    const proposedName = `Proposed ${word()}`;
    const profile = await createNewProfileClaim(kit.prisma, { publicUserId: a.id, fullName: proposedName, gender: 'FEMALE', birthDate: new Date('2011-03-09T00:00:00.000Z'), club: 'CLB Z' });
    claimIds.push(profile.id);

    const byEmail = (await list(`q=${encodeURIComponent(a.email)}&pageSize=50`).expect(200)).body;
    expect(byEmail.data.map((r: { id: string }) => r.id).sort()).toEqual([first.id, profile.id].sort());
    const row = byEmail.data.find((r: { id: string }) => r.id === first.id);
    expect(row).toMatchObject({ kind: 'CLAIM_EXISTING', status: 'PENDING', otherActiveClaims: 1, publicUser: { id: a.id, email: a.email }, proposed: null });
    expect(row.player).toMatchObject({ id: target.id, code: target.code, merged: false, isActive: true });

    const aliasHit = (await list(`q=${encodeURIComponent(`alias ${alias}`)}`).expect(200)).body.data;
    expect(aliasHit).toHaveLength(2);
    const created = (await list(`q=${encodeURIComponent(proposedName.toUpperCase())}&filter[kind]=NEW_PROFILE&filter[status]=PENDING`).expect(200)).body;
    expect(created.total).toBe(1);
    expect(created.data[0]).toMatchObject({ id: profile.id, player: null, proposed: { fullName: proposedName, gender: 'FEMALE', birthYear: 2011, club: 'CLB Z' }, otherActiveClaims: 0 });
    expect(JSON.stringify(byEmail)).not.toMatch(/birthDate|proposedBirthDate|2011-03-09/);
    expect(JSON.stringify(created)).not.toMatch(/birthDate|proposedBirthDate|2011-03-09/);

    expect((await list(`q=${encodeURIComponent(a.email)}&filter[kind]=CLAIM_EXISTING`).expect(200)).body.total).toBe(1);
    expect((await list(`q=${encodeURIComponent(a.email)}&filter[status]=APPROVED`).expect(200)).body.total).toBe(0);
    await list('filter[status]=NOPE').expect(422);
  });
});
