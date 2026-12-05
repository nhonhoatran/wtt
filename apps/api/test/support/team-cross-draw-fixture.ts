import type { AuthTestKit } from './auth-test-kit.js';

/**
 * A second draw (QUALIFYING) of the same sub-event with one tie of the two given team entries. The API keeps all of a
 * team's ties in one draw (p31b I6), so this seeds the rows directly; it models a team that has ties in two draws.
 */
export async function seedSecondDrawTie(kit: AuthTestKit, input: { subEventId: string; eventId: string; side1EntryId: string; side2EntryId: string }) {
  const { prisma } = kit;
  const draw = await prisma.draw.create({ data: { subEventId: input.subEventId, kind: 'QUALIFYING', status: 'PUBLISHED', randomSeed: 'cross-draw-fixture' } });
  const round = await prisma.round.create({ data: { drawId: draw.id, scopeKey: 'S1', number: 1, code: 'F' } });
  const top = await prisma.match.aggregate({ where: { eventId: input.eventId }, _max: { matchNo: true } });
  const match = await prisma.match.create({
    data: {
      eventId: input.eventId,
      subEventId: input.subEventId,
      drawId: draw.id,
      roundId: round.id,
      orderInRound: 1,
      matchNo: (top._max.matchNo ?? 0) + 100,
      side1EntryId: input.side1EntryId,
      side2EntryId: input.side2EntryId,
    },
  });
  return { drawId: draw.id, match };
}
