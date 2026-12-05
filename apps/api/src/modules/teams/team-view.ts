import type { Prisma } from '@kamito/db';
import { UNIT_BRIEF_SELECT, toUnitBrief } from '../units/unit-brief.js';
import type { TeamMemberView, TeamView } from '@kamito/shared';

/** Line-up rows of ties that have a started rubber; `hasPlayed` keeps those of the member's own team entry. */
const STARTED_LINEUPS = {
  where: { match: { teamRubbers: { some: { status: { not: 'SCHEDULED' } } } } },
  select: { match: { select: { side1EntryId: true, side2EntryId: true } } },
} satisfies Prisma.Player$tieLineupSlotsArgs;

/** Birth year only (no phone, email or birth date), as the entry views. */
export const TEAM_SELECT = {
  id: true,
  slug: true,
  name: true,
  nameEn: true,
  club: true,
  unit: { select: UNIT_BRIEF_SELECT },
  captainPlayerId: true,
  members: {
    orderBy: [{ createdAt: 'asc' }, { playerId: 'asc' }],
    select: {
      player: { select: { id: true, code: true, fullName: true, gender: true, birthYear: true, club: true, tieLineupSlots: STARTED_LINEUPS } },
    },
  },
} satisfies Prisma.TeamSelect;

export type TeamRow = Prisma.TeamGetPayload<{ select: typeof TEAM_SELECT }>;

/** Members as entry players (the `players` of a TEAM entry). */
export function teamPlayers(team: TeamRow) {
  return team.members.map(({ player: { id, code, fullName, gender, birthYear, club } }) => ({ id, code, fullName, gender, birthYear, club }));
}

export function toTeamView(team: TeamRow, entryId: string): TeamView {
  const members: TeamMemberView[] = team.members.map(({ player }) => ({
    playerId: player.id,
    fullName: player.fullName,
    code: player.code,
    birthYear: player.birthYear,
    gender: player.gender,
    club: player.club,
    isCaptain: player.id === team.captainPlayerId,
    hasPlayed: player.tieLineupSlots.some(({ match }) => match.side1EntryId === entryId || match.side2EntryId === entryId),
  }));
  return { id: team.id, slug: team.slug, name: team.name, nameEn: team.nameEn, club: team.club, unit: toUnitBrief(team.unit), captainPlayerId: team.captainPlayerId, members };
}
