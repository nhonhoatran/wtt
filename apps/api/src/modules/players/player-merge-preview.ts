import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { membershipConflictMessage, planMembershipMerge } from '../memberships/membership-merge.js';
import { analyseAccountLinks } from './player-merge-account-links.js';

type Db = Pick<Prisma.TransactionClient, 'player' | 'entry' | 'pair' | 'match' | 'playerClaim' | 'registration' | 'teamMember' | 'teamTieLineup' | 'playerIdentity' | 'membership'>;

export type MergeConflictCode = 'SAME_SUB_EVENT' | 'SAME_TIE_LINEUP' | 'PAIR_OF_BOTH' | 'ALREADY_MERGED' | 'SAME_PLAYER' | 'CLAIMED_BY_DIFFERENT_USERS' | 'PENDING_REGISTRATION_CONFLICT' | 'IDENTITY_CONFLICT' | 'MEMBERSHIP_CONFLICT';

export interface MergeConflict {
  code: MergeConflictCode;
  message: string;
  subEventId?: string;
}

const PLAYER_SELECT = { id: true, code: true, fullName: true, club: true, birthYear: true, mergedIntoId: true } as const;

/** Competitors the players are part of: alone, in a pair or as a team member. */
const competitorOfPlayers = (ids: string[]): Prisma.CompetitorWhereInput => ({
  OR: [
    { playerId: { in: ids } },
    { pair: { OR: [{ playerAId: { in: ids } }, { playerBId: { in: ids } }] } },
    { team: { members: { some: { playerId: { in: ids } } } } },
  ],
});

/** Sub-events where any of the players has an entry, alone, through a pair or a team, sorted by id. */
export async function affectedSubEventIds(db: Pick<Db, 'entry'>, playerIds: string[]): Promise<string[]> {
  const rows = await db.entry.findMany({
    where: { competitor: competitorOfPlayers(playerIds) },
    select: { subEventId: true },
    distinct: ['subEventId'],
  });
  return rows.map((row) => row.subEventId).sort();
}

/** Read-only analysis shared by the preview endpoint and the merge transaction. */
export async function analyseMerge(db: Db, targetId: string, sourceId: string) {
  // Sequential: inside an interactive transaction one connection must not run queries in parallel.
  const target = await db.player.findUnique({ where: { id: targetId }, select: PLAYER_SELECT });
  const source = await db.player.findUnique({ where: { id: sourceId }, select: PLAYER_SELECT });
  if (!target || !source) throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });

  const conflicts: MergeConflict[] = [];
  if (targetId === sourceId) {
    conflicts.push({ code: 'SAME_PLAYER', message: 'Không thể gộp một hồ sơ vào chính nó' });
    return { target, source, counts: { entries: 0, pairs: 0, matches: 0, teams: 0 }, identityMoves: false, membershipYears: [], conflicts, canMerge: false };
  }
  for (const player of [target, source]) {
    if (player.mergedIntoId) {
      conflicts.push({ code: 'ALREADY_MERGED', message: `${player.fullName} (${player.code}) đã được gộp vào hồ sơ khác` });
    }
  }

  conflicts.push(...(await analyseAccountLinks(db, targetId, sourceId)));

  // Two different national IDs (unique hashes) mean two different people.
  const withIdentity = new Set((await db.playerIdentity.findMany({ where: { playerId: { in: [targetId, sourceId] } }, select: { playerId: true } })).map((row) => row.playerId));
  if (withIdentity.has(targetId) && withIdentity.has(sourceId)) {
    conflicts.unshift({ code: 'IDENTITY_CONFLICT', message: 'Hai hồ sơ có CCCD khác nhau: không phải cùng một người' });
  }
  const identityMoves = withIdentity.has(sourceId) && !withIdentity.has(targetId);

  // Same membership year on both with money or a waiver on both: BTC decides which one stands.
  const memberships = await planMembershipMerge(db, targetId, sourceId);
  for (const conflict of memberships.conflicts) {
    conflicts.push({ code: 'MEMBERSHIP_CONFLICT', message: membershipConflictMessage(conflict) });
  }

  const pairs = await db.pair.findMany({
    where: { OR: [{ playerAId: sourceId }, { playerBId: sourceId }] },
    select: { playerAId: true, playerBId: true },
  });
  if (pairs.some((pair) => pair.playerAId === targetId || pair.playerBId === targetId)) {
    conflicts.push({ code: 'PAIR_OF_BOTH', message: `${target.fullName} và ${source.fullName} đang là một cặp đôi, gộp sẽ tạo cặp trùng người` });
  }

  const ids = [targetId, sourceId];
  const entries = await db.entry.findMany({
    where: { competitor: competitorOfPlayers(ids) },
    select: {
      id: true,
      subEventId: true,
      subEvent: { select: { code: true, event: { select: { name: true } } } },
      competitor: { select: { playerId: true, pair: { select: { playerAId: true, playerBId: true } }, team: { select: { members: { select: { playerId: true } } } } } },
    },
  });
  const bySubEvent = new Map<string, { label: string; target: Set<string>; source: Set<string>; teamOnly: boolean }>();
  let sourceEntries = 0;
  for (const entry of entries) {
    const { team } = entry.competitor;
    const members = team ? team.members.map((m) => m.playerId) : [entry.competitor.playerId, entry.competitor.pair?.playerAId, entry.competitor.pair?.playerBId];
    const slot = bySubEvent.get(entry.subEventId) ?? { label: `${entry.subEvent.code} (${entry.subEvent.event.name})`, target: new Set(), source: new Set(), teamOnly: true };
    slot.teamOnly &&= team !== null;
    if (members.includes(targetId)) slot.target.add(entry.id);
    if (members.includes(sourceId)) {
      slot.source.add(entry.id);
      if (!team) sourceEntries += 1;
    }
    bySubEvent.set(entry.subEventId, slot);
  }
  for (const [subEventId, slot] of bySubEvent) {
    // Both in the same team is fine (the merged player stays once); any other overlap would enter one person twice.
    const sameTeam = slot.teamOnly && slot.target.size === 1 && slot.source.size === 1 && [...slot.target][0] === [...slot.source][0];
    if (slot.target.size > 0 && slot.source.size > 0 && !sameTeam) {
      conflicts.push({ code: 'SAME_SUB_EVENT', subEventId, message: `Cả hai hồ sơ đều có đăng ký trong nội dung ${slot.label}` });
    }
  }
  // Teammates both named in one tie's line-up are two people (merging would put one player in two slots).
  const slots = await db.teamTieLineup.findMany({ where: { playerId: { in: ids } }, select: { matchId: true, side: true, playerId: true } });
  const sideKey = (row: { matchId: string; side: number }) => `${row.matchId}:${row.side}`;
  const targetSides = new Set(slots.filter((row) => row.playerId === targetId).map(sideKey));
  if (slots.some((row) => row.playerId === sourceId && targetSides.has(sideKey(row)))) {
    conflicts.push({ code: 'SAME_TIE_LINEUP', message: 'Cả hai hồ sơ đều có trong đội hình một trận đồng đội' });
  }

  const sourceCompetitor = {
    competitor: { OR: [{ playerId: sourceId }, { pair: { OR: [{ playerAId: sourceId }, { playerBId: sourceId }] } }] },
  };
  const matches = await db.match.count({
    where: {
      OR: [{ side1Entry: sourceCompetitor }, { side2Entry: sourceCompetitor }],
      AND: [{ OR: [{ resultType: null }, { resultType: { not: 'BYE' } }] }],
    },
  });
  const teams = await db.teamMember.count({ where: { playerId: sourceId } });

  return { target, source, counts: { entries: sourceEntries, pairs: pairs.length, matches, teams }, identityMoves, membershipYears: memberships.moveYears, conflicts, canMerge: conflicts.length === 0 };
}

export function toPreviewView(analysis: Awaited<ReturnType<typeof analyseMerge>>) {
  const brief = ({ id, code, fullName, club, birthYear }: (typeof analysis)['target']) => ({ id, code, fullName, club, birthYear });
  return { target: brief(analysis.target), source: brief(analysis.source), counts: analysis.counts, identityMoves: analysis.identityMoves, membershipYears: analysis.membershipYears, conflicts: analysis.conflicts, canMerge: analysis.canMerge };
}
