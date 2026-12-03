import type { Match } from '@kamito/db';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';
import { createTeamEntry, createTeamPlayers, seedLineup, teamSubEvent, type TeamWorld } from './team-fixtures.js';

/** Public team-event worlds for the public API specs, built on the 31a team fixtures. */
export type TeamRow = { teamId: string; entryId: string; slug: string; name: string; playerIds: string[] };

/** An OFFICIAL rubber (or tie) won 3-0 by `winnerSide`. */
export const won = (winnerSide: 1 | 2) => ({
  status: 'OFFICIAL' as const,
  resultType: 'NORMAL' as const,
  winnerSide,
  games1: winnerSide === 1 ? 3 : 0,
  games2: winnerSide === 1 ? 0 : 3,
  games: [1, 2, 3].map(() => (winnerSide === 1 ? { score1: 11, score2: 5 } : { score1: 5, score2: 11 })),
});

/** A published FIVE_SINGLES sub-event with `teamCount` teams of 3 public players, named by `names(i)`; the world joins `worlds` for cleanup. */
export async function publicTeamWorld(
  kit: AuthTestKit,
  worlds: TeamWorld[],
  options: Parameters<typeof teamSubEvent>[2],
  teamCount: number,
  names: (i: number, tag: string) => string = (i, tag) => `Team ${i} ${tag}`,
) {
  const w = await teamSubEvent(kit, 'FIVE_SINGLES', options);
  worlds.push(w);
  const teams: TeamRow[] = [];
  for (let i = 0; i < teamCount; i++) {
    const playerIds = await createTeamPlayers(kit, w, 3);
    const made = await createTeamEntry(kit.prisma, w.subEventId, names(i, w.tag), playerIds);
    const team = await kit.prisma.team.findUniqueOrThrow({ where: { id: made.teamId } });
    teams.push({ ...made, slug: team.slug, name: team.name, playerIds });
  }
  await kit.prisma.player.updateMany({ where: { id: { in: w.playerIds } }, data: { isPublicProfile: true } });
  const subEvent = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: w.subEventId }, include: { event: true } });
  return { w, teams, slug: subEvent.event.slug, code: subEvent.code };
}

export async function publishTeamDraw(kit: AuthTestKit, cookie: string, subEventId: string, kind: 'MAIN' | 'GROUP') {
  const created = await kit.write('post', `${API}/sub-events/${subEventId}/draws`, cookie, { kind }).expect(201);
  await kit.write('post', `${API}/draws/${created.body.data.id}/publish`, cookie, { expectedVersion: created.body.data.version }).expect(200);
  return created.body.data.id as string;
}

/** Both sides' line-ups of a tie: side 1 A/B/C, side 2 X/Y/Z, in member order. */
export async function seedBothLineups(kit: AuthTestKit, tie: Match, one: TeamRow, two: TeamRow) {
  await seedLineup(kit.prisma, tie.id, 1, { A: one.playerIds[0]!, B: one.playerIds[1]!, C: one.playerIds[2]! });
  await seedLineup(kit.prisma, tie.id, 2, { X: two.playerIds[0]!, Y: two.playerIds[1]!, Z: two.playerIds[2]! });
}
