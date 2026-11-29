import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './support/entries-fixtures.js';
import { cleanupAccountLinks, createClaim, createNewProfileClaim, createRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';

describe('player merge moves visitor account links (real Postgres)', () => {
  let account: PublicAccountKit;
  let kit: AuthTestKit;
  let adminCookie: string;
  let fx: Fixtures;
  let u: Visitor;
  let v: Visitor;

  const man = (label: string) => createPlayer(kit, adminCookie, fx, { fullName: `Liên kết ${label} ${fx.tag}`, gender: 'MALE' });
  const preview = (targetId: string, sourceId: string) => kit.get(`${API}/players/merge/preview?targetId=${targetId}&sourceId=${sourceId}`, adminCookie);
  const merge = (targetId: string, sourceId: string) => kit.write('post', `${API}/players/merge`, adminCookie, { targetId, sourceId, reason: 'Trùng hồ sơ' });
  const claimRow = (id: string) => kit.prisma.playerClaim.findUniqueOrThrow({ where: { id } });
  const regRow = (id: string) => kit.prisma.registration.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    account = await PublicAccountKit.start();
    kit = account.admin;
    const admin = await kit.createUser({ role: 'ADMIN' });
    adminCookie = await kit.signIn(admin);
    fx = await createEventFixtures(kit, adminCookie, ['MS', 'MD']);
    u = await account.visitor('u');
    v = await account.visitor('v');
    await kit.write('post', '/api/v1/auth/step-up', adminCookie, { password: admin.password }).expect(200);
  });

  afterAll(async () => {
    await cleanupAccountLinks(kit.prisma, { publicUserIds: [u.id, v.id] });
    await cleanupFixtures(kit, fx);
    await account.close();
  });

  it('moves the source claim to the target when the target is free', async () => {
    const [target, source] = [await man('t1'), await man('s1')];
    const claim = await createClaim(kit.prisma, { publicUserId: u.id, playerId: source.id, status: 'APPROVED' });
    expect((await preview(target.id, source.id).expect(200)).body.data).toMatchObject({ conflicts: [], canMerge: true });
    await merge(target.id, source.id).expect(200);
    expect(await claimRow(claim.id)).toMatchObject({ playerId: target.id, status: 'APPROVED' });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'player.merge', entityId: target.id } });
    expect(audit.after).toMatchObject({ claimMoves: [{ id: claim.id, action: 'moved' }], registrationMoves: [] });
  });

  it('keeps one claim when the same user holds both: APPROVED beats PENDING, the other is CANCELLED', async () => {
    const [target, source] = [await man('t2'), await man('s2')];
    const onTarget = await createClaim(kit.prisma, { publicUserId: u.id, playerId: target.id, status: 'PENDING' });
    const onSource = await createClaim(kit.prisma, { publicUserId: u.id, playerId: source.id, status: 'APPROVED' });
    await merge(target.id, source.id).expect(200);
    expect(await claimRow(onSource.id)).toMatchObject({ playerId: target.id, status: 'APPROVED' });
    expect((await claimRow(onTarget.id)).status).toBe('CANCELLED');

    const [target2, source2] = [await man('t2b'), await man('s2b')];
    const a = await createClaim(kit.prisma, { publicUserId: u.id, playerId: target2.id, status: 'APPROVED' });
    const b = await createClaim(kit.prisma, { publicUserId: u.id, playerId: source2.id, status: 'APPROVED' });
    await merge(target2.id, source2.id).expect(200);
    expect(await claimRow(a.id)).toMatchObject({ playerId: target2.id, status: 'APPROVED' });
    expect((await claimRow(b.id)).status).toBe('CANCELLED');
  });

  it('refuses when two different users own the profiles (preview and merge agree)', async () => {
    const [target, source] = [await man('t3'), await man('s3')];
    await createClaim(kit.prisma, { publicUserId: v.id, playerId: target.id, status: 'APPROVED' });
    await createClaim(kit.prisma, { publicUserId: u.id, playerId: source.id, status: 'APPROVED' });
    const res = await preview(target.id, source.id).expect(200);
    expect(res.body.data).toMatchObject({ canMerge: false, conflicts: [{ code: 'CLAIMED_BY_DIFFERENT_USERS' }] });
    const refused = await merge(target.id, source.id).expect(409);
    expect(refused.body.error).toMatchObject({ code: 'MERGE_CONFLICT', issues: [{ code: 'CLAIMED_BY_DIFFERENT_USERS' }] });
    expect((await kit.prisma.player.findUniqueOrThrow({ where: { id: source.id } })).mergedIntoId).toBeNull();
  });

  it('re-points pending registrations (sorted) and keeps terminal rows on the source', async () => {
    const [target, source, partner] = [await man('t4'), await man('s4'), await man('x4')];
    const pending = await createRegistration(kit.prisma, { registrantId: u.id, subEventId: fx.subEvents.MD!, playerIds: [source.id, partner.id] });
    const rejected = await createRegistration(kit.prisma, { registrantId: u.id, subEventId: fx.subEvents.MS!, playerIds: [source.id], status: 'REJECTED' });
    await merge(target.id, source.id).expect(200);
    const moved = await regRow(pending.id);
    expect([moved.playerAId, moved.playerBId]).toEqual([target.id, partner.id].sort());
    expect(await regRow(rejected.id)).toMatchObject({ playerAId: source.id, status: 'REJECTED' });
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { action: 'player.merge', entityId: target.id } });
    expect(audit.after).toMatchObject({ registrationMoves: [pending.id] });
  });

  it('refuses a pending registration that would contain the target twice', async () => {
    const [target, source] = [await man('t5'), await man('s5')];
    await createRegistration(kit.prisma, { registrantId: u.id, subEventId: fx.subEvents.MD!, playerIds: [source.id, target.id] });
    const res = await preview(target.id, source.id).expect(200);
    expect(res.body.data.conflicts).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PENDING_REGISTRATION_CONFLICT' })]));
    const refused = await merge(target.id, source.id).expect(409);
    expect(refused.body.error.issues.map((issue: { code: string }) => issue.code)).toContain('PENDING_REGISTRATION_CONFLICT');
  });

  it('refuses when source and target both have a pending registration in the same sub-event', async () => {
    const [target, source, x, y] = [await man('t6'), await man('s6'), await man('x6'), await man('y6')];
    await createRegistration(kit.prisma, { registrantId: u.id, subEventId: fx.subEvents.MD!, playerIds: [source.id, x.id] });
    await createRegistration(kit.prisma, { registrantId: v.id, subEventId: fx.subEvents.MD!, playerIds: [target.id, y.id] });
    const res = await preview(target.id, source.id).expect(200);
    expect(res.body.data).toMatchObject({ canMerge: false, conflicts: [{ code: 'PENDING_REGISTRATION_CONFLICT', subEventId: fx.subEvents.MD }] });
    await merge(target.id, source.id).expect(409);
  });

  it('ignores a pending NEW_PROFILE claim (no player yet) but moves an approved one like any claim', async () => {
    const [target, source] = [await man('t7'), await man('s7')];
    const pendingNew = await createNewProfileClaim(kit.prisma, { publicUserId: v.id });
    const approvedNew = await createNewProfileClaim(kit.prisma, { publicUserId: u.id });
    await kit.prisma.playerClaim.update({
      where: { id: approvedNew.id },
      data: { status: 'APPROVED', playerId: source.id, proposedGender: null, proposedBirthDate: null },
    });
    expect((await preview(target.id, source.id).expect(200)).body.data.conflicts).toEqual([]);
    await merge(target.id, source.id).expect(200);
    expect(await claimRow(pendingNew.id)).toMatchObject({ playerId: null, status: 'PENDING' });
    expect(await claimRow(approvedNew.id)).toMatchObject({ playerId: target.id, status: 'APPROVED', kind: 'NEW_PROFILE' });
  });
});
