import { Injectable } from '@nestjs/common';
import { lockPlayerClaimForUpdate, lockPlayersForShare, type PlayerClaim, type Prisma } from '@kamito/db';
import type { ClaimDecisionBody, ClaimRevokeBody } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { decisionResult } from './claim-decision-result.js';
import { claimKindMismatch, claimNotApproved, claimNotFound, claimNotPending, mapClaimConflict, playerUnavailable } from './player-claim-errors.js';
import { PlayerClaimsQueryService } from './player-claims-query.service.js';

type Tx = Prisma.TransactionClient;

/** Audit payload of a decision: never the proposed name or date of birth. */
export const claimAuditAfter = (claim: Pick<PlayerClaim, 'status' | 'kind' | 'decisionNote' | 'playerId'>, extra: object = {}) => ({
  status: claim.status,
  kind: claim.kind,
  note: claim.decisionNote,
  ...(claim.playerId && { playerId: claim.playerId }),
  ...extra,
});

/** Locks the claim row and returns it fresh; the caller checks its status. */
export async function lockedClaim(tx: Tx, id: string): Promise<PlayerClaim> {
  if (!(await lockPlayerClaimForUpdate(tx, id))) throw claimNotFound();
  return tx.playerClaim.findUniqueOrThrow({ where: { id } });
}

@Injectable()
export class PlayerClaimDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notices: AccountNoticeEnqueueService,
    private readonly claims: PlayerClaimsQueryService,
  ) {}

  /** CLAIM_EXISTING: the visitor becomes the account of that player; the Player row itself is never written. */
  async approve(id: string, adminId: string, body: ClaimDecisionBody) {
    const probe = await this.prisma.playerClaim.findUnique({ where: { id }, select: { kind: true, playerId: true } });
    if (!probe) throw claimNotFound();
    if (probe.kind !== 'CLAIM_EXISTING' || !probe.playerId) throw claimKindMismatch();
    const playerId = probe.playerId;
    try {
      await this.prisma.$transaction(async (tx) => {
        const [player] = await lockPlayersForShare(tx, [playerId]);
        const claim = await lockedClaim(tx, id);
        if (claim.status !== 'PENDING') throw claimNotPending();
        if (!player?.isActive || player.mergedIntoId) throw playerUnavailable();
        const row = await tx.playerClaim.update({ where: { id }, data: { status: 'APPROVED', decisionNote: body.note, reviewedById: adminId, reviewedAt: new Date() } });
        await this.record('playerClaim.approve', claim, row, tx);
      });
    } catch (error) {
      throw mapClaimConflict(error);
    }
    return decisionResult(this.claims, this.notices, id);
  }

  /** Both kinds; a NEW_PROFILE also drops the proposed gender/birth date the state CHECK requires to be gone. */
  async reject(id: string, adminId: string, body: ClaimDecisionBody) {
    await this.prisma.$transaction(async (tx) => {
      const claim = await lockedClaim(tx, id);
      if (claim.status !== 'PENDING') throw claimNotPending();
      const erase = claim.kind === 'NEW_PROFILE' ? { proposedGender: null, proposedBirthDate: null } : {};
      const row = await tx.playerClaim.update({ where: { id }, data: { status: 'REJECTED', decisionNote: body.note, reviewedById: adminId, reviewedAt: new Date(), ...erase } });
      await this.record('playerClaim.reject', claim, row, tx);
    });
    return decisionResult(this.claims, this.notices, id);
  }

  /** The reason goes to the audit log only; the visitor is not mailed and a player created for the claim is kept. */
  async revoke(id: string, adminId: string, body: ClaimRevokeBody) {
    await this.prisma.$transaction(async (tx) => {
      const claim = await lockedClaim(tx, id);
      if (claim.status !== 'APPROVED') throw claimNotApproved();
      const row = await tx.playerClaim.update({ where: { id }, data: { status: 'REVOKED', reviewedById: adminId, reviewedAt: new Date() } });
      await this.audit.record(
        { action: 'playerClaim.revoke', entity: 'PlayerClaim', entityId: id, before: { status: claim.status }, after: claimAuditAfter(row), reason: body.reason },
        tx,
      );
    });
    return decisionResult(this.claims, this.notices, id, { notify: false });
  }

  private record(action: string, before: PlayerClaim, after: PlayerClaim, tx: Tx): Promise<void> {
    return this.audit.record({ action, entity: 'PlayerClaim', entityId: after.id, before: { status: before.status }, after: claimAuditAfter(after) }, tx);
  }
}
