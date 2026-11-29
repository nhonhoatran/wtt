import { randomUUID } from 'node:crypto';
import { createPrismaClient, lockPublicUserForUpdate, type PrismaClient } from '@kamito/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupAccountLinks, createClaim, createNewProfileClaim } from './support/online-registration-fixtures.js';

interface Failure {
  code?: string;
  message: string;
}

async function rejection(promise: Promise<unknown>): Promise<Failure> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return { code: e.code, message: String(e.message) };
  }
  throw new Error('expected the statement to be rejected');
}

describe('account link constraints (real database)', () => {
  let prisma: PrismaClient;
  const tag = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const playerIds: string[] = [];
  let eventId = '';
  let subEventId = '';

  const makeUser = async (label: string) => {
    const user = await prisma.publicUser.create({
      data: { id: randomUUID(), email: `alc-${tag}-${label}@test.kamito.local`, name: label, privacyAcceptedAt: new Date() },
    });
    userIds.push(user.id);
    return user.id;
  };
  const makePlayer = async (label: string) => {
    const player = await prisma.player.create({
      data: {
        code: `ALC-${tag}-${label}`,
        slug: `alc-${tag}-${label}`,
        fullName: `Alc ${label}`,
        gender: 'MALE',
        countryCode: 'VN',
        normalizedName: `alc ${label}`,
      },
    });
    playerIds.push(player.id);
    return player.id;
  };

  beforeAll(async () => {
    prisma = createPrismaClient({ connectionString: process.env.DATABASE_URL! });
    const [eventType, discipline, matchFormat] = await Promise.all([
      prisma.eventType.findFirstOrThrow({ where: { isActive: true } }),
      prisma.discipline.findFirstOrThrow(),
      prisma.matchFormat.findFirstOrThrow(),
    ]);
    const event = await prisma.event.create({
      data: { slug: `alc-${tag}`, name: `Alc ${tag}`, eventTypeId: eventType.id, startDate: new Date('2099-05-01'), endDate: new Date('2099-05-02'), timezone: 'Asia/Ho_Chi_Minh' },
    });
    eventId = event.id;
    const subEvent = await prisma.subEvent.create({
      data: { eventId, disciplineId: discipline.id, code: 'ALC', format: 'KNOCKOUT', matchFormatId: matchFormat.id },
    });
    subEventId = subEvent.id;
  });

  afterAll(async () => {
    if (eventId) await prisma.event.delete({ where: { id: eventId } });
    await cleanupAccountLinks(prisma, { publicUserIds: userIds });
    await prisma.publicUser.deleteMany({ where: { id: { in: userIds } } });
    await prisma.player.deleteMany({ where: { id: { in: playerIds } } });
    await prisma.$disconnect();
  });

  it('rejects a CLAIM_EXISTING row without playerId', async () => {
    const userId = await makeUser('a');
    const error = await rejection(prisma.playerClaim.create({ data: { publicUserId: userId, kind: 'CLAIM_EXISTING', locale: 'vi' } }));
    expect(error.message).toContain('PlayerClaim_kind_shape_check');
  });

  it('rejects a PENDING NEW_PROFILE that already holds a playerId', async () => {
    const userId = await makeUser('b');
    const playerId = await makePlayer('b');
    const error = await rejection(
      prisma.playerClaim.create({
        data: {
          publicUserId: userId,
          kind: 'NEW_PROFILE',
          status: 'PENDING',
          playerId,
          proposedFullName: 'X',
          proposedGender: 'MALE',
          proposedBirthDate: new Date('2010-01-01'),
          locale: 'vi',
        },
      }),
    );
    expect(error.message).toContain('PlayerClaim_new_profile_state_check');
  });

  it('rejects a REJECTED NEW_PROFILE that still holds a birth date', async () => {
    const userId = await makeUser('c');
    const error = await rejection(
      prisma.playerClaim.create({
        data: { publicUserId: userId, kind: 'NEW_PROFILE', status: 'REJECTED', proposedFullName: 'X', proposedBirthDate: new Date('2010-01-01'), locale: 'vi' },
      }),
    );
    expect(error.message).toContain('PlayerClaim_new_profile_state_check');
  });

  it('allows two PENDING NEW_PROFILE requests of one user (NULL playerId never collides)', async () => {
    const userId = await makeUser('d');
    await createNewProfileClaim(prisma, { publicUserId: userId });
    await createNewProfileClaim(prisma, { publicUserId: userId });
    expect(await prisma.playerClaim.count({ where: { publicUserId: userId, kind: 'NEW_PROFILE', status: 'PENDING' } })).toBe(2);
  });

  it('refuses a second APPROVED claim on one player', async () => {
    const first = await makeUser('e1');
    const second = await makeUser('e2');
    const playerId = await makePlayer('e');
    await createClaim(prisma, { publicUserId: first, playerId, status: 'APPROVED' });
    const error = await rejection(createClaim(prisma, { publicUserId: second, playerId, status: 'APPROVED' }));
    expect(error.code).toBe('P2002');
    expect(error.message).toContain('PlayerClaim_player_approved_key');
  });

  it('refuses a duplicate active claim of one user on one player', async () => {
    const userId = await makeUser('f');
    const playerId = await makePlayer('f');
    await createClaim(prisma, { publicUserId: userId, playerId });
    const error = await rejection(createClaim(prisma, { publicUserId: userId, playerId }));
    expect(error.code).toBe('P2002');
  });

  it('refuses an unordered registration pair', async () => {
    const ids = [await makePlayer('g1'), await makePlayer('g2')].sort();
    const userId = await makeUser('g');
    const error = await rejection(
      prisma.registration.create({ data: { registrantId: userId, subEventId, playerAId: ids[1]!, playerBId: ids[0]!, locale: 'vi' } }),
    );
    expect(error.message).toContain('Registration_pair_order_check');
  });

  it('refuses an inverted or half-set registration window', async () => {
    const now = Date.now();
    const inverted = await rejection(
      prisma.event.update({ where: { id: eventId }, data: { registrationOpensAt: new Date(now + 1000), registrationClosesAt: new Date(now) } }),
    );
    expect(inverted.message).toContain('Event_registration_window_check');
    const half = await rejection(prisma.event.update({ where: { id: eventId }, data: { registrationOpensAt: new Date(now) } }));
    expect(half.message).toContain('Event_registration_window_check');
  });

  it('lockPublicUserForUpdate returns the row for a known user and null for an unknown id', async () => {
    const userId = await makeUser('h');
    const result = await prisma.$transaction(async (tx) => ({
      known: await lockPublicUserForUpdate(tx, userId),
      unknown: await lockPublicUserForUpdate(tx, randomUUID()),
    }));
    expect(result.known).toEqual({ id: userId });
    expect(result.unknown).toBeNull();
  });
});
