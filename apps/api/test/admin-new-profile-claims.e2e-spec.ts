import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PUBLIC_MAIL_QUEUE } from '@kamito/shared';
import { cleanupFixtures, createEventFixtures, type Fixtures } from './support/entries-fixtures.js';
import { seedPlayer } from './support/import-test-kit.js';
import { cleanupAccountLinks, createClaim, createNewProfileClaim } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

const BASE = '/api/v1/admin/player-claims';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const word = () => Array.from(randomUUID().replace(/[^0-9a-f]/g, '').slice(0, 8), (c) => LETTERS[parseInt(c, 16) % 26]).join('');
const DOB = new Date('2010-05-04T00:00:00.000Z');

describe('admin new-profile claims: review, create-player, link, reject (real Postgres + Redis)', () => {
  let kit: PublicAccountKit;
  let fx: Fixtures;
  let admin: string;
  let mailQueue: Queue;
  let revalidateQueue: Queue;
  const startedAt = Date.now();
  const tag = word();
  const visitors: Visitor[] = [];
  const claimIds: string[] = [];
  const mine = async (label: string) => { const v = await kit.visitor(label); visitors.push(v); return v; };
  const player = async (name: string, extra: Parameters<typeof seedPlayer>[3] = {}) => {
    const row = await seedPlayer(kit.prisma, tag, name, extra);
    fx.playerIds.push(row.id);
    return row;
  };
  const profile = async (v: Visitor, input: Omit<Parameters<typeof createNewProfileClaim>[1], 'publicUserId'> = {}) => {
    const row = await createNewProfileClaim(kit.prisma, { publicUserId: v.id, ...input });
    claimIds.push(row.id);
    return row;
  };
  const post = (path: string, body: object = {}) => kit.admin.write('post', `${BASE}/${path}`, admin, body);
  const createBody = (name: string, extra: object = {}) => ({ fullName: `${name} ${tag}`, gender: 'MALE', birthDate: '2010-05-04', ...extra });
  const playerCount = () => kit.prisma.player.count({ where: { slug: { startsWith: tag.toLowerCase() } } });

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    admin = await kit.adminCookie();
    fx = await createEventFixtures(kit.admin, admin, ['MS']);
    mailQueue = new Queue(PUBLIC_MAIL_QUEUE, { connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX });
    revalidateQueue = openRevalidateQueue();
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    const created = await kit.prisma.playerClaim.findMany({ where: { id: { in: claimIds }, playerId: { not: null } }, select: { playerId: true } });
    for (const id of claimIds) await (await mailQueue.getJob(`pnotice-claim-${id}`))?.remove().catch(() => undefined);
    await removeOwn(revalidateQueue, startedAt, tag);
    await Promise.all([mailQueue.close(), revalidateQueue.close()]);
    const ids = visitors.map((v) => v.id);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: claimIds } } });
    await cleanupAccountLinks(kit.prisma, { publicUserIds: ids });
    fx.playerIds.push(...created.flatMap((row) => (row.playerId ? [row.playerId] : [])));
    await cleanupFixtures(kit.admin, fx);
    await kit.close();
  }, 120_000);

  it('review shows the full proposal and ranked dedupe candidates', async () => {
    const v = await mine('rev');
    const exact = await player('Nguyen Van A', { gender: 'MALE', birthYear: 1980 });
    const givenName = await player('Tran Van A', { gender: 'MALE', birthYear: 2010 });
    const privatePlayer = await player('Le Hai A', { gender: 'MALE', birthYear: 2010 });
    await kit.prisma.player.update({ where: { id: privatePlayer.id }, data: { isPublicProfile: false } });
    const otherGender = await player('Pham Thi A', { gender: 'FEMALE', birthYear: 2010 });
    const merged = await player('Vo Van A', { gender: 'MALE', birthYear: 2010 });
    await kit.prisma.player.update({ where: { id: merged.id }, data: { mergedIntoId: exact.id } });
    const wrongYear = await player('Do Van A', { gender: 'MALE', birthYear: 1999 });
    await createClaim(kit.prisma, { publicUserId: v.id, playerId: exact.id, status: 'APPROVED' }).then((row) => claimIds.push(row.id));
    const claim = await profile(v, { fullName: `Nguyen Van A ${tag}`, gender: 'MALE', birthDate: DOB, club: 'CLB R' });
    // Proposed name `Nguyen Van A <tag>` shares the given name `<tag>` with every seeded player of this run.
    const res = await kit.admin.get(`${BASE}/${claim.id}/review`, admin).expect(200);
    expect(res.body.data).toMatchObject({ claimId: claim.id, proposed: { fullName: `Nguyen Van A ${tag}`, gender: 'MALE', birthDate: '2010-05-04', club: 'CLB R' } });
    const candidates = res.body.data.candidates as { id: string; match: string; linkedToAccount: boolean }[];
    const byId = new Map(candidates.map((c) => [c.id, c]));
    expect(byId.get(exact.id)).toMatchObject({ match: 'NAME', linkedToAccount: true, birthYear: 1980 });
    expect(byId.get(givenName.id)).toMatchObject({ match: 'NAME_YEAR', linkedToAccount: false });
    expect(byId.get(privatePlayer.id)).toMatchObject({ match: 'NAME_YEAR', isPublicProfile: false });
    for (const excluded of [otherGender, merged, wrongYear]) expect(byId.has(excluded.id)).toBe(false);
    expect(candidates[0]!.match).toBe('NAME');
    expect(candidates.length).toBeLessThanOrEqual(10);

    const existing = await createClaim(kit.prisma, { publicUserId: v.id, playerId: givenName.id });
    claimIds.push(existing.id);
    expect((await kit.admin.get(`${BASE}/${existing.id}/review`, admin).expect(409)).body.error.code).toBe('CLAIM_KIND_MISMATCH');
    await kit.admin.get(`${BASE}/${randomUUID()}/review`, admin).expect(404);
  });

  it('create-player makes a private noindex Player from the edited values in one transaction', async () => {
    const v = await mine('create');
    const claim = await profile(v, { fullName: `Typo ${tag}`, gender: 'FEMALE', birthDate: DOB, club: 'Old club' });
    const body = createBody('Fixed Name', { gender: 'MALE', birthDate: '2009-12-31', club: ' New club ', note: 'ok' });
    const res = await post(`${claim.id}/create-player`, body).expect(200);
    const playerId = res.body.data.playerId as string;
    expect(res.body.data.claim).toMatchObject({ id: claim.id, status: 'APPROVED', note: 'ok', proposed: { fullName: `Typo ${tag}`, gender: null, birthYear: null }, player: { id: playerId, fullName: `Fixed Name ${tag}`, club: 'New club', birthYear: 2009 } });

    const row = await kit.prisma.player.findUniqueOrThrow({ where: { id: playerId } });
    expect(row).toMatchObject({ fullName: `Fixed Name ${tag}`, gender: 'MALE', birthYear: 2009, club: 'New club', isPublicProfile: false, noindex: true });
    expect(row.birthDate?.toISOString().slice(0, 10)).toBe('2009-12-31');
    fx.playerIds.push(playerId);

    const stored = await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } });
    expect(stored).toMatchObject({ status: 'APPROVED', playerId, proposedGender: null, proposedBirthDate: null, proposedFullName: `Typo ${tag}` });
    const playerAudit = await kit.prisma.auditLog.findMany({ where: { entityId: playerId, action: 'player.create' } });
    expect(playerAudit).toHaveLength(1);
    const claimAudit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: claim.id, action: 'playerClaim.approve' } });
    expect(claimAudit.after).toMatchObject({ status: 'APPROVED', kind: 'NEW_PROFILE', playerId, via: 'create' });
    expect(JSON.stringify([claimAudit.before, claimAudit.after])).not.toMatch(/2009|2010|Typo|Fixed/);

    expect([...(await tagsSince(revalidateQueue, startedAt, row.slug))].some((t) => t.includes(row.slug))).toBe(true);
    expect((await mailQueue.getJob(`pnotice-claim-${claim.id}`))?.data).toEqual({ kind: 'CLAIM', id: claim.id });
  });

  it('create-player validates, is not repeatable and refuses other kinds', async () => {
    const v = await mine('inv');
    const claim = await profile(v);
    const before = await playerCount();
    await post(`${claim.id}/create-player`, createBody('Bad', { birthDate: '2010-02-30' })).expect(422);
    await post(`${claim.id}/create-player`, createBody('Future', { birthDate: '2999-01-01' })).expect(422);
    await post(`${claim.id}/create-player`, { fullName: 'x', gender: 'MALE', birthDate: '2010-05-04' }).expect(422);
    expect(await playerCount()).toBe(before);
    expect((await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).status).toBe('PENDING');

    const ok = await post(`${claim.id}/create-player`, createBody('Once')).expect(200);
    fx.playerIds.push(ok.body.data.playerId);
    expect((await post(`${claim.id}/create-player`, createBody('Twice')).expect(409)).body.error.code).toBe('CLAIM_NOT_PENDING');

    const existing = await createClaim(kit.prisma, { publicUserId: v.id, playerId: (await player('Kind')).id });
    claimIds.push(existing.id);
    expect((await post(`${existing.id}/create-player`, createBody('Kind')).expect(409)).body.error.code).toBe('CLAIM_KIND_MISMATCH');
    await post(`${randomUUID()}/create-player`, createBody('Nobody')).expect(404);
  });

  it('link approves against an existing player without touching it and handles the same-user duplicates', async () => {
    const v = await mine('link');
    const target = await player('Linked');
    const before = await kit.prisma.player.findUniqueOrThrow({ where: { id: target.id } });
    const duplicate = await createClaim(kit.prisma, { publicUserId: v.id, playerId: target.id });
    claimIds.push(duplicate.id);
    const claim = await profile(v);

    const res = await post(`${claim.id}/link`, { playerId: target.id, note: 'trùng' }).expect(200);
    expect(res.body.data).toMatchObject({ status: 'APPROVED', note: 'trùng', kind: 'NEW_PROFILE', player: { id: target.id } });
    expect(await kit.prisma.player.findUniqueOrThrow({ where: { id: target.id } })).toEqual(before);
    expect(await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).toMatchObject({ playerId: target.id, proposedGender: null, proposedBirthDate: null });
    expect((await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: duplicate.id } })).status).toBe('CANCELLED');
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: claim.id, action: 'playerClaim.approve' } });
    expect(audit.after).toMatchObject({ via: 'link', playerId: target.id, cancelledIds: [duplicate.id] });
    expect((await mailQueue.getJob(`pnotice-claim-${claim.id}`))?.data).toEqual({ kind: 'CLAIM', id: claim.id });

    const again = await profile(v);
    expect((await post(`${again.id}/link`, { playerId: target.id }).expect(409)).body.error.code).toBe('ALREADY_LINKED');
    const stranger = await mine('link2');
    const strangerClaim = await profile(stranger);
    expect((await post(`${strangerClaim.id}/link`, { playerId: target.id }).expect(409)).body.error.code).toBe('PLAYER_ALREADY_CLAIMED');

    const gone = await player('Gone');
    await kit.prisma.player.update({ where: { id: gone.id }, data: { mergedIntoId: target.id } });
    expect((await post(`${strangerClaim.id}/link`, { playerId: gone.id }).expect(409)).body.error.code).toBe('PLAYER_UNAVAILABLE');
    expect((await post(`${strangerClaim.id}/link`, { playerId: randomUUID() }).expect(409)).body.error.code).toBe('PLAYER_UNAVAILABLE');
    await post(`${strangerClaim.id}/link`, { playerId: 'nope' }).expect(422);
    const existingKind = await createClaim(kit.prisma, { publicUserId: stranger.id, playerId: (await player('K2')).id });
    claimIds.push(existingKind.id);
    expect((await post(`${existingKind.id}/link`, { playerId: target.id }).expect(409)).body.error.code).toBe('CLAIM_KIND_MISMATCH');
  });

  it('reject keeps the proposed name only, creates no Player and queues the notice', async () => {
    const v = await mine('rej');
    const claim = await profile(v, { fullName: `Rejected ${tag}` });
    const before = await playerCount();
    const res = await post(`${claim.id}/reject`, { note: 'Không xác minh được' }).expect(200);
    expect(res.body.data).toMatchObject({ status: 'REJECTED', note: 'Không xác minh được', player: null, proposed: { fullName: `Rejected ${tag}`, gender: null, birthYear: null } });
    expect(await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } })).toMatchObject({ proposedGender: null, proposedBirthDate: null, proposedFullName: `Rejected ${tag}`, playerId: null });
    expect(await playerCount()).toBe(before);
    expect((await mailQueue.getJob(`pnotice-claim-${claim.id}`))?.data).toEqual({ kind: 'CLAIM', id: claim.id });
    const noReview = await kit.admin.get(`${BASE}/${claim.id}/review`, admin).expect(200);
    expect(noReview.body.data).toMatchObject({ proposed: { gender: null, birthDate: null }, candidates: [] });
  });

  it('create-player racing reject on one claim has exactly one winner and no orphan Player', async () => {
    for (let round = 0; round < 5; round += 1) {
      const v = await mine(`race${round}`);
      const claim = await profile(v);
      const name = `Race${word()}`;
      const results = await Promise.all([
        post(`${claim.id}/create-player`, createBody(name)),
        post(`${claim.id}/reject`, {}),
      ]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([200, 409]);
      const stored = await kit.prisma.playerClaim.findUniqueOrThrow({ where: { id: claim.id } });
      const created = await kit.prisma.player.findMany({ where: { fullName: `${name} ${tag}` } });
      fx.playerIds.push(...created.map((p) => p.id));
      if (stored.status === 'APPROVED') expect(created.map((p) => p.id)).toEqual([stored.playerId]);
      else expect([stored.status, created.length]).toEqual(['REJECTED', 0]);
    }
  });
});
