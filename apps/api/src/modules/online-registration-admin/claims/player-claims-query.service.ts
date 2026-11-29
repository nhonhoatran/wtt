import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { normalizePersonName, type AdminClaimReview, type AdminPlayerClaimRow, type AdminPlayerCandidate, type PaginationQueryShape } from '@kamito/shared';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CLAIM_ROW_INCLUDE, toClaimRow } from './admin-player-claim-view.js';
import { claimKindMismatch, claimNotFound } from './player-claim-errors.js';
import { CANDIDATE_LIMIT, candidateMatch, candidateWhere } from './player-claim-candidates.js';

export const claimListFilters = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'CANCELLED']).optional(),
  kind: z.enum(['CLAIM_EXISTING', 'NEW_PROFILE']).optional(),
});

type ClaimWithRelations = Prisma.PlayerClaimGetPayload<{ include: typeof CLAIM_ROW_INCLUDE }>;
const ACTIVE = ['PENDING', 'APPROVED'] as const;
const CANDIDATE_SELECT = {
  id: true,
  code: true,
  fullName: true,
  normalizedName: true,
  publicDisplayName: true,
  club: true,
  gender: true,
  birthYear: true,
  isPublicProfile: true,
  claims: { where: { status: 'APPROVED' }, select: { id: true }, take: 1 },
} satisfies Prisma.PlayerSelect;

function searchWhere(q: string | undefined): Prisma.PlayerClaimWhereInput {
  if (!q) return {};
  const contains = { contains: q, mode: 'insensitive' } as const;
  return {
    OR: [
      { player: { normalizedName: { contains: normalizePersonName(q) } } },
      { player: { publicDisplayName: contains } },
      { proposedFullName: contains },
      { publicUser: { email: contains } },
    ],
  };
}

@Injectable()
export class PlayerClaimsQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PaginationQueryShape, filters: z.infer<typeof claimListFilters>) {
    const where: Prisma.PlayerClaimWhereInput = { AND: [{ ...(filters.status && { status: filters.status }), ...(filters.kind && { kind: filters.kind }) }, searchWhere(query.q)] };
    const [rows, total] = await Promise.all([
      this.prisma.playerClaim.findMany({
        where,
        include: CLAIM_ROW_INCLUDE,
        orderBy: [{ createdAt: query.sort?.direction ?? 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.playerClaim.count({ where }),
    ]);
    return { data: await this.toRows(rows), total, page: query.page, pageSize: query.pageSize };
  }

  /** One claim as the list shows it; used as the response of every decision. */
  async row(id: string): Promise<AdminPlayerClaimRow> {
    const claim = await this.prisma.playerClaim.findUnique({ where: { id }, include: CLAIM_ROW_INCLUDE });
    if (!claim) throw claimNotFound();
    const [row] = await this.toRows([claim]);
    return row!;
  }

  /** otherActiveClaims: one groupBy per page. */
  private async toRows(rows: ClaimWithRelations[]): Promise<AdminPlayerClaimRow[]> {
    const playerIds = [...new Set(rows.flatMap((row) => (row.playerId ? [row.playerId] : [])))];
    const grouped = playerIds.length
      ? await this.prisma.playerClaim.groupBy({ by: ['playerId'], where: { playerId: { in: playerIds }, status: { in: [...ACTIVE] } }, _count: { _all: true } })
      : [];
    const activeByPlayer = new Map(grouped.map((group) => [group.playerId, group._count._all]));
    return rows.map((row) => {
      const active = row.playerId ? (activeByPlayer.get(row.playerId) ?? 0) : 0;
      const self = row.status === 'PENDING' || row.status === 'APPROVED' ? 1 : 0;
      return toClaimRow(row, Math.max(0, active - self));
    });
  }

  async review(id: string): Promise<{ data: AdminClaimReview }> {
    const claim = await this.prisma.playerClaim.findUnique({ where: { id } });
    if (!claim) throw claimNotFound();
    if (claim.kind !== 'NEW_PROFILE' || !claim.proposedFullName) throw claimKindMismatch();
    const proposed = {
      fullName: claim.proposedFullName,
      gender: claim.proposedGender,
      birthDate: claim.proposedBirthDate?.toISOString().slice(0, 10) ?? null,
      club: claim.proposedClub,
    };
    // Gender and birth date are erased at decision; a decided request has nothing left to match on.
    if (!claim.proposedGender || !claim.proposedBirthDate) return { data: { claimId: id, proposed, candidates: [] } };
    const where = candidateWhere({ fullName: claim.proposedFullName, gender: claim.proposedGender, birthYear: claim.proposedBirthDate.getUTCFullYear() });
    const byName = await this.prisma.player.findMany({
      where: { ...where, normalizedName: normalizePersonName(claim.proposedFullName) },
      select: CANDIDATE_SELECT,
      orderBy: [{ code: 'asc' }],
      take: CANDIDATE_LIMIT,
    });
    const rest =
      byName.length < CANDIDATE_LIMIT
        ? await this.prisma.player.findMany({
            where: { AND: [where, { id: { notIn: byName.map((player) => player.id) } }] },
            select: CANDIDATE_SELECT,
            orderBy: [{ code: 'asc' }],
            take: CANDIDATE_LIMIT - byName.length,
          })
        : [];
    const candidates = [...byName, ...rest].map(({ normalizedName, claims, ...player }): AdminPlayerCandidate => ({
      ...player,
      linkedToAccount: claims.length > 0,
      match: candidateMatch(normalizedName, claim.proposedFullName!),
    }));
    return { data: { claimId: id, proposed, candidates } };
  }
}
