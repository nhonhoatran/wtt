import { ForbiddenException } from '@nestjs/common';
import { can } from '@kamito/shared';
import { describe, expect, it } from 'vitest';
import type { PlayerCreationService } from '../../players/player-creation.service.js';
import { planPartnerDecision } from './registration-partner-decision.js';

const create = { create: { fullName: 'Tran Thi B', gender: 'FEMALE' as const, birthDate: '2011-03-09', club: null } };
const PLAYER_ID = '3f2b8c1e-9d4a-4e6b-8a1c-0b7d5e2f4a69';

describe('planPartnerDecision permission', () => {
  // No current role has tournaments.update without players.create (only ADMIN has both), so this proves the check on the function itself.
  // A role without players.create is refused before the create service is touched, hence no collaborator is needed.
  it('refuses create for a role without players.create, before any read', async () => {
    expect(can('RESULTS_OPERATOR', 'players', 'create')).toBe(false);
    const never = {} as PlayerCreationService;
    await expect(planPartnerDecision(never, create, 'RESULTS_OPERATOR')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a link through for any role: no player is created', async () => {
    const never = {} as PlayerCreationService;
    await expect(planPartnerDecision(never, { playerId: PLAYER_ID }, 'RESULTS_OPERATOR')).resolves.toEqual({ kind: 'LINK', playerId: PLAYER_ID });
  });
});
