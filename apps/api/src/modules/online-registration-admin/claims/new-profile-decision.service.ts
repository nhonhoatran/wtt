import { Injectable } from '@nestjs/common';
import { lockPlayerClaimForUpdate, lockPlayersForShare } from '@kamito/db';
import type { ClaimLinkBody, NewProfileCreatePlayerBody } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { parseBody } from '../../../common/validation/parse-body.js';
import { AccountNoticeEnqueueService } from '../../account-notices/account-notice-enqueue.service.js';
import { createPlayerBody } from '../../players/player-dtos.js';
import { mapPlayerSlugConflict, PlayerCreationService } from '../../players/player-creation.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { decisionResult } from './claim-decision-result.js';
import { alreadyLinked, claimKindMismatch, claimNotFound, claimNotPending, mapClaimConflict, playerUnavailable } from './player-claim-errors.js';
import { claimAuditAfter, lockedClaim } from './player-claim-decision.service.js';
import { PlayerClaimsQueryService } from './player-claims-query.service.js';

const ACTIVE = ['PENDING', 'APPROVED'] as const;
/** The state CHECK requires a decided NEW_PROFILE to have no gender / date of birth left. */
const ERASED_PROPOSAL = { proposedGender: null, proposedBirthDate: null } as const;

@Injectable()
export class NewProfileDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notices: AccountNoticeEnqueueService,
    private readonly claims: PlayerClaimsQueryService,
    private readonly playerCreation: PlayerCreationService,
  ) {}

  private async probe(id: string) {
    const probe = await this.prisma.playerClaim.findUnique({ where: { id }, select: { kind: true, publicUserId: true } });
    if (!probe) throw claimNotFound();
    if (probe.kind !== 'NEW_PROFILE') throw claimKindMismatch();
    return probe;
  }

  /** Creates a private, noindex Player through the single admin create path from the (admin-edited) proposal. */
  async createPlayer(id: string, adminId: string, body: NewProfileCreatePlayerBody) {
    await this.probe(id);
    const playerBody = parseBody(createPlayerBody, {
      fullName: body.fullName,
      gender: body.gender,
      birthDate: body.birthDate,
      club: body.club,
      isPublicProfile: false,
      noindex: true,
    });
    const prepared = await this.playerCreation.prepare(playerBody);
    let created: { id: string; slug: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const claim = await lockedClaim(tx, id);
        if (claim.status !== 'PENDING') throw claimNotPending();
        // The new Player row is invisible to other transactions until commit, so claim-then-create cannot deadlock.
        const player = await this.playerCreation.createInTx(tx, playerBody, prepared);
        const row = await tx.playerClaim.update({
          where: { id },
          data: { status: 'APPROVED', playerId: player.id, decisionNote: body.note, reviewedById: adminId, reviewedAt: new Date(), ...ERASED_PROPOSAL },
        });
        await this.audit.record(
          { action: 'playerClaim.approve', entity: 'PlayerClaim', entityId: id, before: { status: claim.status }, after: claimAuditAfter(row, { via: 'create' }) },
          tx,
        );
        return player;
      });
    } catch (error) {
      throw mapPlayerSlugConflict(error);
    }
    const warnings = await this.playerCreation.afterCommit(created.slug);
    return decisionResult(this.claims, this.notices, id, { warnings, extra: { playerId: created.id } });
  }

  /** Points a NEW_PROFILE request at an existing Player; the Player row (and its consent flags) is never written. */
  async link(id: string, adminId: string, body: ClaimLinkBody) {
    const { publicUserId } = await this.probe(id);
    try {
      await this.prisma.$transaction(async (tx) => {
        const [target] = await lockPlayersForShare(tx, [body.playerId]);
        const sameUser = await tx.playerClaim.findMany({ where: { publicUserId, playerId: body.playerId, status: { in: [...ACTIVE] } }, select: { id: true } });
        for (const lockId of [...new Set([id, ...sameUser.map((row) => row.id)])].sort()) await lockPlayerClaimForUpdate(tx, lockId);
        const claim = await lockedClaim(tx, id);
        if (claim.status !== 'PENDING') throw claimNotPending();
        if (!target?.isActive || target.mergedIntoId) throw playerUnavailable();
        const others = await tx.playerClaim.findMany({ where: { publicUserId, playerId: body.playerId, status: { in: [...ACTIVE] }, id: { not: id } } });
        if (others.some((other) => other.status === 'APPROVED')) throw alreadyLinked();
        const cancelledIds = others.map((other) => other.id);
        if (cancelledIds.length) await tx.playerClaim.updateMany({ where: { id: { in: cancelledIds } }, data: { status: 'CANCELLED' } });
        const row = await tx.playerClaim.update({
          where: { id },
          data: { status: 'APPROVED', playerId: body.playerId, decisionNote: body.note, reviewedById: adminId, reviewedAt: new Date(), ...ERASED_PROPOSAL },
        });
        await this.audit.record(
          { action: 'playerClaim.approve', entity: 'PlayerClaim', entityId: id, before: { status: claim.status }, after: claimAuditAfter(row, { via: 'link', cancelledIds }) },
          tx,
        );
      });
    } catch (error) {
      throw mapClaimConflict(error);
    }
    return decisionResult(this.claims, this.notices, id);
  }
}
