import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
type Db = Pick<PrismaClient, 'playerClaim'> | Pick<Tx, 'playerClaim'>;

/**
 * Lock order for online-registration writers: PublicUser (visitor claim creation only) first,
 * then the existing SubEvent -> Player order, then claim / registration rows, before EventMatchCounter.
 */
export async function lockRegistrationForUpdate(tx: Tx, id: string): Promise<{ id: string } | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Registration" WHERE "id" = ${id} FOR UPDATE`;
  return rows[0] ?? null;
}

export async function lockPlayerClaimForUpdate(tx: Tx, id: string): Promise<{ id: string } | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "PlayerClaim" WHERE "id" = ${id} FOR UPDATE`;
  return rows[0] ?? null;
}

/** Serialises one visitor's own request creation so pending caps are exact. NO KEY UPDATE (not UPDATE) so FK inserts for the same user's sessions/mails do not wait. Taken first. */
export async function lockPublicUserForUpdate(tx: Tx, id: string): Promise<{ id: string } | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "PublicUser" WHERE "id" = ${id} FOR NO KEY UPDATE`;
  return rows[0] ?? null;
}

/** Player ids the visitor owns through APPROVED claims (pending NEW_PROFILE rows have no player yet). */
export async function ownedPlayerIds(db: Db, publicUserId: string): Promise<string[]> {
  const rows = await db.playerClaim.findMany({
    where: { publicUserId, status: 'APPROVED', playerId: { not: null } },
    select: { playerId: true },
  });
  return rows.flatMap((row) => (row.playerId ? [row.playerId] : []));
}

/**
 * Locks the visitor's APPROVED claim rows FOR SHARE (ids ascending) so a concurrent revoke waits for the caller's transaction.
 * Take it after the Player share lock (same order as player merge: Player -> PlayerClaim), before reading `ownedPlayerIds`.
 */
export async function lockApprovedClaimsForShare(tx: Tx, publicUserId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "PlayerClaim" WHERE "publicUserId" = ${publicUserId} AND "status" = 'APPROVED' ORDER BY "id" FOR SHARE`;
}
