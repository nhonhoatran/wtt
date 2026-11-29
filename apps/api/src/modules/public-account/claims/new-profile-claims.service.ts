import { Injectable } from '@nestjs/common';
import { lockPublicUserForUpdate } from '@kamito/db';
import { cleanPersonName, newProfileClaimBody, normalizePersonName, PUBLIC_NEW_PROFILE_PENDING_MAX, type PublicClaimView } from '@kamito/shared';
import { AuditService } from '../../../common/audit/audit.service.js';
import { parseBody } from '../../../common/validation/parse-body.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { visitorError } from '../common/visitor-errors.js';
import { PUBLIC_CLAIM_SELECT, toPublicClaimView } from './public-claim-view.js';

/** Proposal for a player not yet in the system: no Player is created or read, and nothing becomes public. */
@Injectable()
export class NewProfileClaimsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(publicUserId: string, rawBody: unknown): Promise<PublicClaimView> {
    const body = parseBody(newProfileClaimBody, rawBody);
    const fullName = cleanPersonName(body.fullName);
    const key = normalizePersonName(fullName);
    const birthDate = new Date(`${body.birthDate}T00:00:00.000Z`);
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockPublicUserForUpdate(tx, publicUserId))) throw visitorError('UNAUTHORIZED');
      const pending = await tx.playerClaim.findMany({
        where: { publicUserId, kind: 'NEW_PROFILE', status: 'PENDING' },
        select: { proposedFullName: true, proposedBirthDate: true },
      });
      const duplicate = pending.some(
        (row) => row.proposedBirthDate?.getTime() === birthDate.getTime() && normalizePersonName(row.proposedFullName ?? '') === key,
      );
      if (duplicate) throw visitorError('CLAIM_EXISTS');
      if (pending.length >= PUBLIC_NEW_PROFILE_PENDING_MAX) throw visitorError('CLAIM_LIMIT');

      const row = await tx.playerClaim.create({
        data: {
          publicUserId,
          kind: 'NEW_PROFILE',
          proposedFullName: fullName,
          proposedGender: body.gender,
          proposedBirthDate: birthDate,
          proposedClub: body.club ?? null,
          locale: body.locale,
        },
        select: PUBLIC_CLAIM_SELECT,
      });
      // Ids and kind only: the proposed name and birth date are personal data of a possible minor.
      await this.audit.record(
        { action: 'playerClaim.create', entity: 'PlayerClaim', entityId: row.id, after: { kind: 'NEW_PROFILE' }, actorPublicUserId: publicUserId },
        tx,
      );
      return toPublicClaimView(row);
    });
  }
}
