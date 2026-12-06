import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { loadPublicTie } from './public-tie-detail.js';

const format = { bestOf: 5, pointsPerGame: 11, winBy: 2 } as const;
const tie = { id: 'tie-1', status: 'SCHEDULED', teamFormat: 'FIVE_SINGLES' };
const rubber = (number: number, status: string) => ({ number, status, resultType: null, winnerSide: null, games1: null, games2: null, games: [] });

/** Recording client: the first select (rubbers only) answers `rubbers`, a select with line-ups answers `detail`. */
function recorder(rubbers: ReturnType<typeof rubber>[], detail: object) {
  const findUnique = vi.fn(async ({ select }: { select: Record<string, unknown> }) => ('teamLineups' in select ? detail : { teamRubbers: rubbers }));
  return { prisma: { match: { findUnique } } as unknown as PrismaService, findUnique };
}

const member = (playerId: string) => ({ competitor: { team: { members: [{ playerId }] } } });
const player = (id: string) => ({ id, fullName: `Name ${id}`, fullNameEn: null, publicDisplayName: null, club: null, isPublicProfile: false, isActive: true, mergedIntoId: null });
const detail = {
  teamLineups: [{ side: 1, slot: 'A', playerId: 'p1', player: player('p1') }, { side: 2, slot: 'X', playerId: 'p2', player: player('p2') }],
  side1Entry: member('p1'),
  side2Entry: member('p2'),
};

describe('loadPublicTie reads', () => {
  it('an unstarted tie issues one query with no line-up or roster select and never loads a player', async () => {
    const { prisma, findUnique } = recorder([1, 2, 3, 4, 5].map((n) => rubber(n, 'SCHEDULED')), detail);
    const result = await loadPublicTie(prisma, tie, format);
    expect(findUnique).toHaveBeenCalledTimes(1);
    const select = findUnique.mock.calls[0]![0].select;
    expect(Object.keys(select)).toEqual(['teamAbcSide', 'teamRubbers']);
    expect(result?.lineups).toBeNull();
    expect(result?.rubbers.every((r) => r.side1Players.length === 0 && r.side2Players.length === 0)).toBe(true);
  });

  it('a started tie issues the second read and names the saved line-up', async () => {
    const { prisma, findUnique } = recorder([rubber(1, 'LIVE'), ...[2, 3, 4, 5].map((n) => rubber(n, 'SCHEDULED'))], detail);
    const result = await loadPublicTie(prisma, { ...tie, status: 'LIVE' }, format);
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(Object.keys(findUnique.mock.calls[1]![0].select).sort()).toEqual(['side1Entry', 'side2Entry', 'teamLineups']);
    expect(result?.lineups?.side1.map((l) => [l.slot, l.player.name])).toEqual([['A', 'Name p1']]);
    expect(result?.rubbers[0]?.side1Players.map((p) => p.name)).toEqual(['Name p1']);
  });

  it('drops a line-up player who left the team', async () => {
    const { prisma } = recorder([rubber(1, 'LIVE')], { ...detail, side1Entry: member('someone-else') });
    const result = await loadPublicTie(prisma, { ...tie, status: 'LIVE' }, format);
    expect(result?.lineups?.side1).toEqual([]);
  });

  it('is null for a non-team match and a missing row', async () => {
    const { prisma, findUnique } = recorder([], detail);
    expect(await loadPublicTie(prisma, { ...tie, teamFormat: null }, format)).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
    const none = { match: { findUnique: vi.fn(async () => null) } } as unknown as PrismaService;
    expect(await loadPublicTie(none, tie, format)).toBeNull();
  });
});
