import { ConflictException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { lockPlayersForShare, type Prisma } from '@kamito/db';
import { can, type PartnerDecisionBody, type UserRoleName } from '@kamito/shared';
import { parseBody } from '../../../common/validation/parse-body.js';
import { createPlayerBody, type CreatePlayerBody } from '../../players/player-dtos.js';
import { PlayerCreationService, type PreparedPlayerCreate } from '../../players/player-creation.service.js';
import { playerUnavailable } from '../claims/player-claim-errors.js';

type Tx = Prisma.TransactionClient;

export const partnerDecisionRequired = () =>
  new ConflictException({ code: 'PARTNER_DECISION_REQUIRED', message: 'Cần chọn hoặc tạo hồ sơ cho VĐV cùng cặp trước khi duyệt' });
export const partnerNotProposed = () =>
  new UnprocessableEntityException({ code: 'PARTNER_NOT_PROPOSED', message: 'Yêu cầu này không có VĐV cùng cặp do người đăng ký nhập' });

/** What the approval does with the typed partner; reads that must happen outside the transaction are already done. */
export type PartnerPlan =
  | { kind: 'LINK'; playerId: string }
  | { kind: 'CREATE'; body: CreatePlayerBody; prepared: PreparedPlayerCreate };

export interface ResolvedPartner {
  playerId: string;
  via: 'LINKED' | 'CREATED';
  /** Set when a profile was created: the caller revalidates its public cache tags after commit. */
  createdSlug?: string;
}

/**
 * Same single create path as new-profile approval: a private, noindex Player built from the (admin-edited) typed data.
 * Creating a profile needs `players.create` on top of the route permission, as the new-profile create-player route does.
 */
export async function planPartnerDecision(creation: PlayerCreationService, decision: PartnerDecisionBody, role: UserRoleName): Promise<PartnerPlan> {
  if ('playerId' in decision) return { kind: 'LINK', playerId: decision.playerId };
  if (!can(role, 'players', 'create')) throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Permission denied' });
  const body = parseBody(createPlayerBody, { ...decision.create, isPublicProfile: false, noindex: true });
  return { kind: 'CREATE', body, prepared: await creation.prepare(body) };
}

/** Player ids to share-lock with the registrant own player: only a link names an existing second player. */
export const partnerLockIds = (plan: PartnerPlan | null): string[] => (plan?.kind === 'LINK' ? [plan.playerId] : []);

/**
 * Call after the Registration row lock. A link takes the target (share-locked earlier) and refuses a missing, inactive or merged profile;
 * a create inserts the Player now, so a failed approval rolls it back with the rest.
 */
export async function resolvePartner(tx: Tx, creation: PlayerCreationService, plan: PartnerPlan): Promise<ResolvedPartner> {
  if (plan.kind === 'LINK') {
    const [target] = await lockPlayersForShare(tx, [plan.playerId]);
    if (!target?.isActive || target.mergedIntoId) throw playerUnavailable();
    return { playerId: plan.playerId, via: 'LINKED' };
  }
  const created = await creation.createInTx(tx, plan.body, plan.prepared);
  return { playerId: created.id, via: 'CREATED', createdSlug: created.slug };
}
