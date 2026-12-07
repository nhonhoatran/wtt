import type { PrismaClient } from '@kamito/db';
import { membershipSettings, membershipYearOf, playerSettings, type EntryImportRawRow } from '@kamito/shared';
import type { SubEventInfo } from './entry-row-mapper.js';
import { readSetting } from '../read-setting.js';
import { loadValidMemberIds } from './membership-lookup.js';
import { loadPlayerIndex } from './player-lookup.js';
import { competitorKey, type EvaluationContext } from './row-evaluator.js';

export async function loadSubEventInfos(prisma: Pick<PrismaClient, 'subEvent'>, eventId: string): Promise<Map<string, SubEventInfo>> {
  const rows = await prisma.subEvent.findMany({
    where: { eventId },
    select: {
      id: true,
      code: true,
      hasQualifying: true,
      maxEntries: true,
      discipline: { select: { competitorKind: true, genderRule: true } },
      category: { select: { name: true, minAge: true, maxAge: true } },
    },
  });
  return new Map(
    rows.map((row) => [
      row.code.toUpperCase(),
      {
        id: row.id,
        code: row.code,
        competitorKind: row.discipline.competitorKind,
        genderRule: row.discipline.genderRule,
        hasQualifying: row.hasQualifying,
        maxEntries: row.maxEntries,
        category: row.category,
      } satisfies SubEventInfo,
    ]),
  );
}

export async function loadEvaluationContext(
  prisma: PrismaClient,
  eventId: string,
  rows: EntryImportRawRow[],
  currentYear: number,
): Promise<EvaluationContext> {
  const [event, subEvents, ageMethod, units, membershipRequired] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { startDate: true } }),
    loadSubEventInfos(prisma, eventId),
    readSetting(prisma, playerSettings.ageCalculation),
    prisma.unit.findMany({ select: { id: true, code: true, isActive: true } }),
    readSetting(prisma, membershipSettings.membershipRequiredForEntry),
  ]);
  const wanted = rows.flatMap((row) => [
    { code: row.player1Code || null, fullName: row.player1Name ?? '' },
    { code: row.player2Code || null, fullName: row.player2Name ?? '' },
  ]);
  const index = await loadPlayerIndex(prisma, wanted);
  // Switch off (default): no query, no membership issues.
  const membershipYear = membershipYearOf(event.startDate);
  const membership = membershipRequired
    ? { required: true, year: membershipYear, validIds: await loadValidMemberIds(prisma, [...index.byCode.values(), ...[...index.byName.values()].flat()].map((player) => player.id), membershipYear) }
    : undefined;

  const entries = await prisma.entry.findMany({
    where: { subEventId: { in: [...subEvents.values()].map((subEvent) => subEvent.id) }, status: 'CONFIRMED' },
    select: { id: true, subEventId: true, stage: true, seed: true, competitor: { select: { playerId: true, pair: { select: { playerAId: true, playerBId: true } } } } },
  });
  const existingEntries = new Map<string, { id: string }>();
  const enteredPlayers = new Set<string>();
  const existingSeeds = new Map<string, string>();
  for (const entry of entries) {
    const ids = entry.competitor.playerId ? [entry.competitor.playerId] : [entry.competitor.pair!.playerAId, entry.competitor.pair!.playerBId];
    existingEntries.set(competitorKey(entry.subEventId, ids), { id: entry.id });
    ids.forEach((id) => enteredPlayers.add(`${entry.subEventId}|${id}`));
    if (entry.seed !== null) existingSeeds.set(`${entry.subEventId}|${entry.stage}|${entry.seed}`, entry.id);
  }
  return { membership, subEvents, index, ageMethod, eventStartDate: event.startDate, currentYear, existingEntries, enteredPlayers, existingSeeds, unitsByCode: new Map(units.filter((unit) => unit.isActive).map((unit) => [unit.code.toUpperCase(), unit.id])), inactiveUnitCodes: new Set(units.filter((unit) => !unit.isActive).map((unit) => unit.code.toUpperCase())) };
}
