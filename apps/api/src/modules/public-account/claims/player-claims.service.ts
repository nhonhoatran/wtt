import { Injectable } from '@nestjs/common';
import { Prisma, lockPlayersForShare, lockPublicUserForUpdate } from '@kamito/db';
import { createClaimBody, PUBLIC_ACCOUNT_LIST_MAX, PUBLIC_CLAIM_PENDING_MAX, type PublicClaimView } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { parseBody } from '../../../common/validation/parse-body.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { lookupVisiblePlayerWhere } from '../common/player-lookup-visibility.js';
import { visitorError } from '../common/visitor-errors.js';
import { PUBLIC_CLAIM_SELECT, toPublicClaimView } from './public-claim-view.js';

@Injectable()
export class PlayerClaimsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(publicUserId: string): Promise<PublicClaimView[]> {
    const rows = await this.prisma.playerClaim.findMany({
      where: { publicUserId },
      select: PUBLIC_CLAIM_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PUBLIC_ACCOUNT_LIST_MAX,
    });
    return rows.map(toPublicClaimView);
  }

  async create(publicUserId: string, rawBody: unknown): Promise<PublicClaimView> {
    const body = parseBody(createClaimBody, rawBody);
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Lock order: PublicUser first (exact per-user cap), then Player share (serialises with merge).
        if (!(await lockPublicUserForUpdate(tx, publicUserId))) throw visitorError('UNAUTHORIZED');
        await lockPlayersForShare(tx, [body.playerId]);
        const visible = await tx.player.findFirst({ where: { AND: [{ id: body.playerId }, lookupVisiblePlayerWhere()] }, select: { id: true } });
        if (!visible) throw visitorError('PLAYER_NOT_FOUND');

        const active = await tx.playerClaim.findFirst({
          where: { publicUserId, playerId: body.playerId, status: { in: ['PENDING', 'APPROVED'] } },
          select: { id: true },
        });
        if (active) throw visitorError('CLAIM_EXISTS');
        const pending = await tx.playerClaim.count({ where: { publicUserId, kind: 'CLAIM_EXISTING', status: 'PENDING' } });
        if (pending >= PUBLIC_CLAIM_PENDING_MAX) throw visitorError('CLAIM_LIMIT');

        const row = await tx.playerClaim.create({
          data: { publicUserId, kind: 'CLAIM_EXISTING', playerId: body.playerId, locale: body.locale },
          select: PUBLIC_CLAIM_SELECT,
        });
        await this.audit.record(
          { action: 'playerClaim.create', entity: 'PlayerClaim', entityId: row.id, after: { kind: 'CLAIM_EXISTING', playerId: body.playerId }, actorPublicUserId: publicUserId },
          tx,
        );
        return toPublicClaimView(row);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw visitorError('CLAIM_EXISTS');
      throw error;
    }
  }
}
