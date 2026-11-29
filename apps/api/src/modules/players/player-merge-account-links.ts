import type { Prisma } from '@kamito/db';
import { orderPairIds } from '@kamito/db';
import type { MergeConflict } from './player-merge-preview.js';

type Db = Pick<Prisma.TransactionClient, 'playerClaim' | 'registration'>;
type Tx = Prisma.TransactionClient;

export interface ClaimMove {
  id: string;
  action: 'moved' | 'cancelled';
}

const ACTIVE = ['PENDING', 'APPROVED'] as const;

/**
 * Locks the claim and registration rows that mention either player (claims first, then registrations, ids ascending),
 * so a concurrent approval cannot slip between the analysis and the move. Pending NEW_PROFILE claims have no playerId and never match.
 */
export async function lockAccountLinkRows(tx: Tx, playerIds: string[]): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "PlayerClaim" WHERE "playerId" = ANY(${playerIds}::text[]) ORDER BY "id" FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "Registration" WHERE "playerAId" = ANY(${playerIds}::text[]) OR "playerBId" = ANY(${playerIds}::text[]) ORDER BY "id" FOR UPDATE`;
}

const pendingRegistrationsOf = (db: Db, sourceId: string) =>
  db.registration.findMany({
    where: { status: 'PENDING', OR: [{ playerAId: sourceId }, { playerBId: sourceId }] },
    select: { id: true, subEventId: true, playerAId: true, playerBId: true },
    orderBy: { id: 'asc' },
  });

/** Conflicts that stop a merge because of visitor account links; shared by the preview and the merge transaction. */
export async function analyseAccountLinks(db: Db, targetId: string, sourceId: string): Promise<MergeConflict[]> {
  const conflicts: MergeConflict[] = [];
  const approved = await db.playerClaim.findMany({
    where: { playerId: { in: [targetId, sourceId] }, status: 'APPROVED' },
    select: { playerId: true, publicUserId: true },
  });
  const targetOwner = approved.find((claim) => claim.playerId === targetId)?.publicUserId;
  const sourceOwner = approved.find((claim) => claim.playerId === sourceId)?.publicUserId;
  if (targetOwner && sourceOwner && targetOwner !== sourceOwner) {
    conflicts.push({ code: 'CLAIMED_BY_DIFFERENT_USERS', message: 'Hai hồ sơ đang được liên kết với hai tài khoản khác nhau' });
  }

  const moved = new Set<string>();
  for (const row of await pendingRegistrationsOf(db, sourceId)) {
    const other = row.playerAId === sourceId ? row.playerBId : row.playerAId;
    const message = 'Có yêu cầu đăng ký trực tuyến đang chờ duyệt bị trùng khi gộp hồ sơ';
    if (other === targetId || moved.has(row.subEventId)) {
      conflicts.push({ code: 'PENDING_REGISTRATION_CONFLICT', subEventId: row.subEventId, message });
      continue;
    }
    moved.add(row.subEventId);
    const members = [targetId, ...(other ? [other] : [])];
    const clash = await db.registration.findFirst({
      where: { subEventId: row.subEventId, status: 'PENDING', id: { not: row.id }, OR: [{ playerAId: { in: members } }, { playerBId: { in: members } }] },
      select: { id: true },
    });
    if (clash) conflicts.push({ code: 'PENDING_REGISTRATION_CONFLICT', subEventId: row.subEventId, message });
  }
  return conflicts;
}

/** Re-points the source's active claims and PENDING registrations to the target (call only after `analyseAccountLinks` found no conflict). */
export async function moveAccountLinks(tx: Tx, targetId: string, sourceId: string): Promise<{ claimMoves: ClaimMove[]; registrationMoves: string[] }> {
  const claims = await tx.playerClaim.findMany({
    where: { playerId: { in: [targetId, sourceId] }, status: { in: [...ACTIVE] } },
    select: { id: true, playerId: true, publicUserId: true, status: true },
    orderBy: { id: 'asc' },
  });
  const targetClaims = new Map(claims.filter((claim) => claim.playerId === targetId).map((claim) => [claim.publicUserId, claim]));
  const claimMoves: ClaimMove[] = [];
  const toMove: string[] = [];
  const cancelled: string[] = [];
  for (const claim of claims.filter((c) => c.playerId === sourceId)) {
    const same = targetClaims.get(claim.publicUserId);
    if (!same) {
      toMove.push(claim.id);
    } else if (claim.status === 'APPROVED' && same.status === 'PENDING') {
      cancelled.push(same.id);
      toMove.push(claim.id);
    } else {
      cancelled.push(claim.id);
    }
  }
  // Cancel first so the (user, player) partial unique never sees two active rows.
  if (cancelled.length) await tx.playerClaim.updateMany({ where: { id: { in: cancelled } }, data: { status: 'CANCELLED' } });
  if (toMove.length) await tx.playerClaim.updateMany({ where: { id: { in: toMove } }, data: { playerId: targetId } });
  claimMoves.push(...toMove.map((id) => ({ id, action: 'moved' as const })), ...cancelled.map((id) => ({ id, action: 'cancelled' as const })));

  const registrationMoves: string[] = [];
  for (const row of await pendingRegistrationsOf(tx, sourceId)) {
    const other = row.playerAId === sourceId ? row.playerBId : row.playerAId;
    const [playerAId, playerBId] = other ? orderPairIds(targetId, other) : [targetId, null];
    await tx.registration.update({ where: { id: row.id }, data: { playerAId, playerBId } });
    registrationMoves.push(row.id);
  }
  return { claimMoves, registrationMoves };
}
