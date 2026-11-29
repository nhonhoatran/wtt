import { randomUUID } from 'node:crypto';
import type { Gender, PlayerClaimStatus, Prisma, PrismaClient, RegistrationStatus } from '@kamito/db';

const HOUR_MS = 3_600_000;

/** Publishes the event and opens its online-registration window (default now-1h .. now+1d). */
export async function openEventForRegistration(
  prisma: PrismaClient,
  eventId: string,
  { opensAt, closesAt }: { opensAt?: Date; closesAt?: Date } = {},
) {
  const now = Date.now();
  return prisma.event.update({
    where: { id: eventId },
    data: {
      publishStatus: 'PUBLISHED',
      registrationOpensAt: opensAt ?? new Date(now - HOUR_MS),
      registrationClosesAt: closesAt ?? new Date(now + 24 * HOUR_MS),
    },
  });
}

export function createClaim(
  prisma: PrismaClient,
  input: { publicUserId: string; playerId: string; status?: PlayerClaimStatus; locale?: string },
) {
  return prisma.playerClaim.create({
    data: {
      publicUserId: input.publicUserId,
      playerId: input.playerId,
      kind: 'CLAIM_EXISTING',
      status: input.status ?? 'PENDING',
      locale: input.locale ?? 'vi',
    },
  });
}

/** PENDING NEW_PROFILE request; defaults satisfy the state CHECK (gender + full birth date required while pending). */
export function createNewProfileClaim(
  prisma: PrismaClient,
  input: { publicUserId: string; fullName?: string; gender?: Gender; birthDate?: Date; club?: string; locale?: string },
) {
  return prisma.playerClaim.create({
    data: {
      publicUserId: input.publicUserId,
      kind: 'NEW_PROFILE',
      status: 'PENDING',
      proposedFullName: input.fullName ?? `Newcomer ${randomUUID().slice(0, 8)}`,
      proposedGender: input.gender ?? 'MALE',
      proposedBirthDate: input.birthDate ?? new Date('2010-05-04T00:00:00.000Z'),
      proposedClub: input.club,
      locale: input.locale ?? 'vi',
    },
  });
}

/** Player ids are sorted so the pair-order CHECK (playerAId < playerBId) holds. */
export function createRegistration(
  prisma: PrismaClient,
  input: {
    registrantId: string;
    subEventId: string;
    playerIds: [string] | [string, string];
    status?: RegistrationStatus;
    flags?: Prisma.InputJsonValue;
    locale?: string;
  },
) {
  const [playerAId, playerBId] = [...input.playerIds].sort();
  return prisma.registration.create({
    data: {
      registrantId: input.registrantId,
      subEventId: input.subEventId,
      playerAId: playerAId!,
      playerBId: playerBId ?? null,
      status: input.status ?? 'PENDING',
      flags: input.flags ?? [],
      locale: input.locale ?? 'vi',
    },
  });
}

/** Removes claims and registrations of the given visitors; Players stay, as in other specs. */
export async function cleanupAccountLinks(prisma: PrismaClient, { publicUserIds }: { publicUserIds: string[] }): Promise<void> {
  if (!publicUserIds.length) return;
  await prisma.registration.deleteMany({ where: { registrantId: { in: publicUserIds } } });
  await prisma.playerClaim.deleteMany({ where: { publicUserId: { in: publicUserIds } } });
}
