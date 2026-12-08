import type { Prisma } from '@kamito/db';
import { isHttpsUrl, type PublicDrawKind, type PublicMatchCard, type PublicMatchStream } from '@kamito/shared';
import { parseMatchStream } from '../matches/match-stream-url.js';
import { PUBLIC_SIDE_SELECT } from './public-bracket.query.js';
import { PUBLIC_FORMAT_SELECT, PUBLIC_TIE_RUBBERS_SELECT, publicMatchFormat, publicMatchTotals } from './public-live-games.js';
import { subEventNames, toPublicSource, toPublicTable, toSide } from './public-bracket.serializer.js';

const NAMED = { select: { name: true, nameEn: true } } as const;

export const PUBLIC_MATCH_CARD_SELECT = {
  matchNo: true,
  status: true,
  resultType: true,
  winnerSide: true,
  games1: true,
  games2: true,
  isVoided: true,
  scheduledAt: true,
  streamUrl: true,
  table: { select: { code: true, displayName: true } },
  side1Source: true,
  side2Source: true,
  side1Entry: PUBLIC_SIDE_SELECT,
  side2Entry: PUBLIC_SIDE_SELECT,
  games: { orderBy: { number: 'asc' }, select: { number: true, score1: true, score2: true } },
  teamRubbers: PUBLIC_TIE_RUBBERS_SELECT,
  round: { select: { code: true, number: true, matchFormat: PUBLIC_FORMAT_SELECT } },
  group: { select: { code: true } },
  draw: { select: { kind: true, matchFormat: PUBLIC_FORMAT_SELECT } },
  subEvent: { select: { code: true, name: true, nameEn: true, teamFormat: true, discipline: NAMED, category: NAMED, matchFormat: PUBLIC_FORMAT_SELECT } },
} satisfies Prisma.MatchSelect;

export type PublicMatchCardRow = Prisma.MatchGetPayload<{ select: typeof PUBLIC_MATCH_CARD_SELECT }>;

/** Whitelist serializer for one match card; callers only pass rows already filtered by publicScope.match (no BYE). */
export function toPublicMatchCard(m: PublicMatchCardRow): PublicMatchCard {
  const resultType = m.resultType === 'BYE' ? null : m.resultType;
  return {
    matchNo: m.matchNo,
    subEvent: { code: m.subEvent.code, ...subEventNames(m.subEvent) },
    drawKind: m.draw.kind as PublicDrawKind | 'GROUP',
    round: { code: m.round.code, number: m.round.number },
    groupCode: m.group?.code ?? null,
    status: m.status,
    resultType,
    winnerSide: m.winnerSide === 1 || m.winnerSide === 2 ? m.winnerSide : null,
    ...publicMatchTotals(m, publicMatchFormat(m), m.subEvent.teamFormat),
    scheduledAt: m.scheduledAt?.toISOString() ?? null,
    table: toPublicTable(m.table),
    side1: toSide(m.side1Entry),
    side2: toSide(m.side2Entry),
    side1Source: toPublicSource(m.side1Source),
    side2Source: toPublicSource(m.side2Source),
    games: m.games.map((g) => ({ number: g.number, score1: g.score1, score2: g.score2 })),
    voided: m.isVoided,
    ...(m.streamUrl !== null && { hasStream: true }),
  };
}

/**
 * Detail-only stream block. The embed is computed on every read, never stored: a stored link whose host later leaves
 * VIDEO_EMBED_HOSTS degrades to a plain link (url as stored) instead of an iframe outside the CSP.
 */
export function toPublicStream(streamUrl: string | null, streamLabel: string | null): PublicMatchStream | null {
  if (streamUrl === null) return null;
  const parsed = parseMatchStream(streamUrl);
  if (parsed) return { url: parsed.url, label: streamLabel, embed: parsed.embed };
  return isHttpsUrl(streamUrl) ? { url: streamUrl, label: streamLabel, embed: null } : null;
}
