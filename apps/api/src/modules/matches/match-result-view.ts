import type { Prisma } from '@kamito/db';
import type { TieView } from '@kamito/shared';
import { pickMatchFormat } from '../draws/round-format-view.js';
import type { MatchPeople } from './match-people.js';
import { ENTRY_BRIEF_SELECT, toEntryBrief } from './match-view.js';

const FORMAT_SELECT = { select: { name: true, bestOf: true, pointsPerGame: true, winBy: true } } as const;

export const MATCH_RESULT_INCLUDE = {
  round: { select: { code: true, number: true, matchFormat: FORMAT_SELECT } },
  draw: { select: { kind: true, status: true, matchFormat: FORMAT_SELECT } },
  subEvent: {
    select: {
      code: true,
      name: true,
      // Team sub-events only: the tie preset; a match of such a sub-event is a tie.
      teamFormat: true,
      // Team sub-events only: the A-B-C side is drawn per tie (Match.teamAbcSide).
      teamSideByLot: true,
      matchFormat: FORMAT_SELECT,
      discipline: { select: { id: true, code: true, name: true, colorHex: true } },
    },
  },
  group: { select: { code: true } },
  session: { select: { code: true } },
  table: { select: { code: true, displayName: true } },
  side1Entry: { select: ENTRY_BRIEF_SELECT },
  side2Entry: { select: ENTRY_BRIEF_SELECT },
} satisfies Prisma.MatchInclude;

export const MATCH_DETAIL_INCLUDE = {
  ...MATCH_RESULT_INCLUDE,
  games: { orderBy: { number: 'asc' }, select: { number: true, score1: true, score2: true } },
} satisfies Prisma.MatchInclude;

export type MatchResultRow = Prisma.MatchGetPayload<{ include: typeof MATCH_RESULT_INCLUDE }>;
export type MatchDetailRow = Prisma.MatchGetPayload<{ include: typeof MATCH_DETAIL_INCLUDE }>;

/** Round overrides draw, draw overrides sub-event. */
export const resolveMatchFormat = (m: MatchResultRow) => pickMatchFormat(m.round, m.draw, m.subEvent);

/** A pending walkover waits for its winner to arrive; it is completed by the system, not by result entry. */
export const isPendingWalkover = (m: Pick<MatchResultRow, 'resultType' | 'status'>) => m.resultType === 'WALKOVER' && m.status === 'SCHEDULED';

export const isReadyForResult = (m: Pick<MatchResultRow, 'side1EntryId' | 'side2EntryId' | 'resultType' | 'status' | 'isVoided'>) =>
  Boolean(m.side1EntryId && m.side2EntryId) && m.resultType !== 'BYE' && !m.isVoided && !isPendingWalkover(m);

export function toMatchResultItem(m: MatchResultRow, people: Pick<MatchPeople, 'umpire' | 'canEnter'>) {
  return {
    id: m.id,
    matchNo: m.matchNo,
    eventId: m.eventId,
    subEventId: m.subEventId,
    subEventCode: m.subEvent.code,
    subEventName: m.subEvent.name ?? m.subEvent.code,
    discipline: m.subEvent.discipline,
    isTie: m.subEvent.teamFormat !== null,
    drawKind: m.draw.kind,
    roundCode: m.round.code,
    roundNumber: m.round.number,
    groupCode: m.group?.code ?? null,
    status: m.status,
    resultType: m.resultType,
    winnerSide: m.winnerSide === 1 || m.winnerSide === 2 ? m.winnerSide : null,
    games1: m.games1,
    games2: m.games2,
    side1: toEntryBrief(m.side1Entry),
    side2: toEntryBrief(m.side2Entry),
    ready: isReadyForResult(m),
    version: m.version,
    sessionId: m.sessionId,
    sessionCode: m.session?.code ?? null,
    tableId: m.tableId,
    tableCode: m.table?.code ?? null,
    tableName: m.table ? (m.table.displayName ?? m.table.code) : null,
    orderInSession: m.orderInSession,
    scheduledAt: m.scheduledAt?.toISOString() ?? null,
    startedAt: m.startedAt?.toISOString() ?? null,
    finishedAt: m.finishedAt?.toISOString() ?? null,
    officialAt: m.officialAt?.toISOString() ?? null,
    estimatedMinutesOverride: m.estimatedMinutesOverride,
    scheduleVersion: m.scheduleVersion,
    umpire: people.umpire,
    stream: m.streamUrl === null ? null : { url: m.streamUrl, label: m.streamLabel },
    canEnter: people.canEnter,
  };
}

/**
 * `officialBy` / `amendedBy` are staff display names behind plain id columns (so `resolveMatchPeople` looks them up); null when unknown or gone.
 * `tie` is the line-ups, rosters and rubbers of a team tie (`loadTieView`), null for other matches.
 */
export function toMatchDetail(m: MatchDetailRow, people: MatchPeople, tie: TieView | null = null) {
  return {
    ...toMatchResultItem(m, people),
    games: m.games,
    format: resolveMatchFormat(m),
    officialBy: people.officialBy,
    amendedAt: m.amendedAt?.toISOString() ?? null,
    amendedBy: people.amendedBy,
    tie,
  };
}
