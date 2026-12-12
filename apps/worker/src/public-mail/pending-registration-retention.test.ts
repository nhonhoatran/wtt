import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dataRetentionSettings } from '@kamito/shared';
import { redriveUnsentAccountNotices } from './account-notice-redrive.js';
import { purgeStalePending } from './pending-registration-retention.js';
import { createExpiryFixture } from './registration-payment-expiry.fixtures.js';

const { f, logger, setup, teardown, registration, endedSubEvent, state } = createExpiryFixture();
const MODE = dataRetentionSettings.pendingPurgeMode.key;
const DAYS = dataRetentionSettings.pendingPurgeDays.key;
const DAY = 86_400_000;
const claimIds: string[] = [];
const claimUserIds: string[] = [];
const regIds: string[] = [];
// The database is shared with other suites: every run is limited to this file's own rows.
const own = () => ({ registrationIds: regIds, claimIds });
const run = () => purgeStalePending(f.prisma, logger, undefined, own());

const setSettings = async (mode: string, days = 365) => {
  for (const [key, value] of [[MODE, mode], [DAYS, days]] as const) {
    await f.prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
};

async function existingClaimPlayerId(registrationId: string): Promise<string> {
  const owned = await f.prisma.registration.findUniqueOrThrow({ where: { id: registrationId }, select: { playerAId: true } });
  return owned.playerAId;
}

async function claim(label: string, { kind = 'NEW_PROFILE', ageDays = 400, status = 'PENDING' }: { kind?: 'NEW_PROFILE' | 'CLAIM_EXISTING'; ageDays?: number; status?: 'PENDING' | 'REJECTED' } = {}) {
  const publicUserId = randomUUID();
  await f.prisma.publicUser.create({ data: { id: publicUserId, email: `retention-${publicUserId}-${label}@example.test`, name: 'Retention', emailVerified: true, privacyAcceptedAt: new Date() } });
  claimUserIds.push(publicUserId);
  const playerId = kind === 'CLAIM_EXISTING' ? await existingClaimPlayerId(regIds[0]!) : null;
  const id = randomUUID();
  claimIds.push(id);
  await f.prisma.playerClaim.create({
    data: {
      id, publicUserId, kind, status, locale: 'vi', createdAt: new Date(Date.now() - ageDays * DAY),
      ...(kind === 'NEW_PROFILE'
        ? { proposedFullName: 'New Kid', proposedClub: 'CLB', ...(status === 'PENDING' ? { proposedGender: 'MALE' as const, proposedBirthDate: new Date('2012-05-05') } : {}) }
        : { playerId }),
    },
  });
  return id;
}
const claimState = (id: string) => f.prisma.playerClaim.findUniqueOrThrow({ where: { id }, select: { playerId: true, status: true, proposedGender: true, proposedBirthDate: true, notifiedAt: true, reviewedAt: true } });
const audits = (entity: string, ids: string[]) => f.prisma.auditLog.findMany({ where: { entity, entityId: { in: ids }, action: { endsWith: '.retentionClose' } } });

describe('purgeStalePending (real Postgres)', () => {
  let oldEnded: string;
  let recentEnded: string;
  const reg: Record<string, string> = {};

  beforeAll(async () => {
    await setup();
    oldEnded = await endedSubEvent('old', 500);
    recentEnded = await endedSubEvent('recent', 100);
    reg.partner = await registration('partner', { feeVnd: 0, partner: true, subEventId: oldEnded });
    reg.plain = await registration('plain', { feeVnd: 0, subEventId: oldEnded });
    reg.paid = await registration('paid', { paid: true, subEventId: oldEnded });
    reg.receipt = await registration('receipt', { receipt: true, subEventId: oldEnded });
    // What a receipt row looks like after its own retention cleared the receipt columns.
    reg.fee = await registration('fee', { subEventId: oldEnded });
    reg.recent = await registration('recent', { feeVnd: 0, subEventId: recentEnded });
    reg.running = await registration('running', { feeVnd: 0 });
    reg.cancelled = await registration('cancelled', { feeVnd: 0, status: 'CANCELLED', subEventId: oldEnded });
    regIds.push(...Object.values(reg));
  }, 60_000);

  afterAll(async () => {
    if (f.prisma) {
      await f.prisma.appSetting.deleteMany({ where: { key: { in: [MODE, DAYS] } } });
      await f.prisma.auditLog.deleteMany({ where: { entity: 'PlayerClaim', entityId: { in: claimIds } } });
      await f.prisma.playerClaim.deleteMany({ where: { id: { in: claimIds } } });
      await f.prisma.publicUser.deleteMany({ where: { id: { in: claimUserIds } } });
    }
    await teardown();
  });

  it('refuses a missing owned registration even when other players exist', async () => {
    expect(await f.prisma.player.count()).toBeGreaterThan(0);
    await expect(existingClaimPlayerId(randomUUID())).rejects.toMatchObject({ code: 'P2025' });
  });

  it('default setting (no row) is off: nothing is read from the data tables, nothing changes', async () => {
    await f.prisma.appSetting.deleteMany({ where: { key: { in: [MODE, DAYS] } } });
    const result = await run();
    expect(result).toEqual({ mode: 'off', registrations: { eligible: 0, closed: 0 }, claims: { eligible: 0, closed: 0 }, sampleIds: [] });
    expect(await state(reg.plain!)).toMatchObject({ status: 'PENDING' });
  });

  it('dry run counts the eligible rows and writes nothing', async () => {
    const newClaim = await claim('dry');
    await setSettings('dry-run');
    const result = await run();
    expect(result.mode).toBe('dry-run');
    // Counts the whole backlog, not a page of it.
    expect(result.registrations.eligible).toBe(2);
    expect(result.claims.eligible).toBe(1);
    expect(result.registrations.closed + result.claims.closed).toBe(0);
    expect(result.sampleIds.length).toBeLessThanOrEqual(50);
    expect(await state(reg.partner!)).toMatchObject({ status: 'PENDING', partnerGender: 'FEMALE' });
    expect(await claimState(newClaim)).toMatchObject({ status: 'PENDING', proposedGender: 'MALE' });
    expect(await audits('Registration', [reg.partner!])).toHaveLength(0);
  });

  it('apply closes only never-decided, money-free rows; erases gender and birth date; audits as SYSTEM; second run is a no-op', async () => {
    const stale = await claim('stale');
    const fresh = await claim('fresh', { ageDays: 100 });
    const existing = await claim('existing', { kind: 'CLAIM_EXISTING' });
    const rejected = await claim('rejected', { status: 'REJECTED' });
    await setSettings('apply');
    const result = await run();
    expect(result.mode).toBe('apply');
    expect(result.registrations.closed).toBe(2);

    for (const id of [reg.partner!, reg.plain!]) {
      expect(await state(id), id).toMatchObject({ status: 'CANCELLED', cancelReason: null, cancelledAt: expect.any(Date), partnerGender: null, partnerBirthDate: null });
    }
    expect((await f.prisma.registration.findUniqueOrThrow({ where: { id: reg.plain! }, select: { notifiedAt: true } })).notifiedAt).not.toBeNull();
    expect(await state(reg.paid!)).toMatchObject({ status: 'PENDING' });
    expect(await state(reg.receipt!)).toMatchObject({ status: 'PENDING' });
    expect(await state(reg.fee!)).toMatchObject({ status: 'PENDING' });
    expect(await state(reg.recent!)).toMatchObject({ status: 'PENDING' });
    expect(await state(reg.running!)).toMatchObject({ status: 'PENDING' });
    expect(await state(reg.cancelled!)).toMatchObject({ status: 'CANCELLED', cancelReason: 'REGISTRANT' });

    expect(await claimState(stale)).toMatchObject({ status: 'REJECTED', proposedGender: null, proposedBirthDate: null, notifiedAt: expect.any(Date), reviewedAt: expect.any(Date) });
    expect(await claimState(fresh)).toMatchObject({ status: 'PENDING', proposedGender: 'MALE' });
    expect(await claimState(existing)).toMatchObject({ status: 'PENDING' });
    const owned = await f.prisma.registration.findUniqueOrThrow({ where: { id: regIds[0]! }, select: { playerAId: true } });
    expect((await claimState(existing)).playerId).toBe(owned.playerAId);
    expect(await claimState(rejected)).toMatchObject({ status: 'REJECTED', notifiedAt: null });

    const regAudit = await audits('Registration', [reg.partner!, reg.plain!, reg.paid!, reg.receipt!]);
    expect(regAudit.map((a) => a.entityId).sort()).toEqual([reg.partner!, reg.plain!].sort());
    expect(regAudit[0]).toMatchObject({ actorType: 'SYSTEM', actorId: 'system', action: 'registration.retentionClose', before: { status: 'PENDING' }, after: { status: 'CANCELLED' } });
    const claimAudit = await audits('PlayerClaim', [stale, fresh, existing]);
    expect(claimAudit).toHaveLength(1);
    expect(JSON.stringify(claimAudit[0])).not.toMatch(/MALE|2012/);

    const again = await run();
    expect(again.registrations.closed + again.claims.closed).toBe(0);
    expect(await audits('Registration', [reg.partner!, reg.plain!])).toHaveLength(2);
  });

  it('a purged claim is silent: the notice redrive finds nothing to send for it', async () => {
    const added: string[] = [];
    const queue = { add: async (_name: string, data: { id: string }) => { added.push(data.id); return {} as never; }, getJob: async () => undefined };
    const target = await claim('silent');
    await setSettings('apply');
    await run();
    expect((await claimState(target)).status).toBe('REJECTED');
    await redriveUnsentAccountNotices(f.prisma, queue as never, logger, new Date(Date.now() + 3_600_000));
    expect(added).not.toContain(target);
    expect(added).not.toContain(reg.plain);
  });
});
