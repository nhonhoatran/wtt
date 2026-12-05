import type { Prisma } from '@kamito/db';
import { UNIT_BRIEF_SELECT, toUnitBrief } from '../units/unit-brief.js';
import { TEAM_SELECT, teamPlayers, toTeamView } from '../teams/team-view.js';

const PLAYER_BRIEF = { select: { id: true, code: true, fullName: true, gender: true, birthYear: true, club: true } } as const;

export const ENTRY_INCLUDE = {
  unit: { select: UNIT_BRIEF_SELECT },
  competitor: {
    select: {
      id: true,
      type: true,
      displayName: true,
      player: PLAYER_BRIEF,
      pair: { select: { playerA: PLAYER_BRIEF, playerB: PLAYER_BRIEF } },
      team: { select: TEAM_SELECT },
    },
  },
} satisfies Prisma.EntryInclude;

type EntryRow = Prisma.EntryGetPayload<{ include: typeof ENTRY_INCLUDE }>;

export function toEntryView(entry: EntryRow) {
  const { competitor } = entry;
  const { team } = competitor;
  // TEAM: the roster is the entry's players.
  const players = team ? teamPlayers(team) : competitor.player ? [competitor.player] : competitor.pair ? [competitor.pair.playerA, competitor.pair.playerB] : [];
  return {
    id: entry.id,
    subEventId: entry.subEventId,
    status: entry.status,
    stage: entry.stage,
    quotaType: entry.quotaType,
    seed: entry.seed,
    notes: entry.notes,
    unit: toUnitBrief(entry.unit),
    eligibilityOverrideReason: entry.eligibilityOverrideReason,
    rankingAtEntry: entry.rankingAtEntry,
    pointsAtEntry: entry.pointsAtEntry,
    createdAt: entry.createdAt,
    competitor: { id: competitor.id, type: competitor.type, displayName: competitor.displayName, players },
    team: team ? toTeamView(team, entry.id) : null,
  };
}

export function entryAuditFields(entry: { status: string; stage: string; quotaType: string; seed: number | null; notes: string | null; unitId: string | null }) {
  return { status: entry.status, stage: entry.stage, quotaType: entry.quotaType, seed: entry.seed, notes: entry.notes, unitId: entry.unitId };
}
