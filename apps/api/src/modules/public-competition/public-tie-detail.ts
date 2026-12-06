import type { Prisma } from '@kamito/db';
import type { ScoreFormat } from '@kamito/competition-engine';
import { rubberPlayerIds, rubberSlots, sideSlots, tieScore, type PublicGame, type PublicPlayerName, type PublicTie, type TieLineupRow } from '@kamito/shared';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PLAYER_SELECT } from './public-bracket.query.js';
import { toPlayerName } from './public-bracket.serializer.js';
import { publicGameTotals, tieFormatOf } from './public-live-games.js';

const RUBBERS_SELECT = {
  teamAbcSide: true,
  teamRubbers: {
    orderBy: { number: 'asc' },
    select: { number: true, status: true, resultType: true, winnerSide: true, games1: true, games2: true, games: true },
  },
} satisfies Prisma.MatchSelect;

/** Names and both side rosters: read only for a started tie. */
const LINEUPS_SELECT = {
  teamLineups: { select: { side: true, slot: true, playerId: true, player: PLAYER_SELECT } },
  side1Entry: { select: { competitor: { select: { team: { select: { members: { select: { playerId: true } } } } } } } },
  side2Entry: { select: { competitor: { select: { team: { select: { members: { select: { playerId: true } } } } } } } },
} satisfies Prisma.MatchSelect;

const isInt = (value: unknown): value is number => Number.isInteger(value);

/** Stored rubber games are JSON `[{ score1, score2 }]`; anything else is dropped. */
function toGames(raw: Prisma.JsonValue): PublicGame[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((g, i) => (g && typeof g === 'object' && !Array.isArray(g) && isInt(g.score1) && isInt(g.score2) ? [{ number: i + 1, score1: g.score1, score2: g.score2 }] : []));
}

const sideOf = (value: number | null): 1 | 2 | null => (value === 1 || value === 2 ? value : null);

/**
 * Rubbers of a tie (first query, no player data) and, only once it has started, its line-ups (second query); null for a match that is not a tie.
 * The one place that hides line-ups: until a rubber has started, `lineups` is null and no rubber names a player, so a tie
 * decided without play (walkover, DQ) never publishes its orders. A line-up player who is no longer a member of that
 * side's team (side changed, member removed) is dropped.
 */
export async function loadPublicTie(
  prisma: PrismaService,
  tie: { id: string; status: string; teamFormat: string | null },
  format: ScoreFormat,
): Promise<PublicTie | null> {
  const preset = tieFormatOf(tie.teamFormat);
  if (!preset) return null;
  const row = await prisma.match.findUnique({ where: { id: tie.id }, select: RUBBERS_SELECT });
  if (!row) return null;
  const abcSide = row.teamAbcSide === 2 ? 2 : 1;
  const started = row.teamRubbers.some((r) => r.status !== 'SCHEDULED');
  const detail = started ? await prisma.match.findUnique({ where: { id: tie.id }, select: LINEUPS_SELECT }) : null;
  const members = (entry: NonNullable<typeof detail>['side1Entry'] | undefined) => new Set(entry?.competitor.team?.members.map((m) => m.playerId) ?? []);
  const roster = { 1: members(detail?.side1Entry), 2: members(detail?.side2Entry) } as Record<number, Set<string>>;
  const lineup = detail ? detail.teamLineups.filter((l) => roster[l.side]?.has(l.playerId)) : [];
  const lineupRows: TieLineupRow[] = lineup.flatMap((l) => (l.side === 1 || l.side === 2 ? [{ side: l.side, slot: l.slot, playerId: l.playerId }] : []));
  const names = new Map<string, PublicPlayerName>(lineup.map((l) => [l.playerId, toPlayerName(l.player)]));
  const named = (ids: string[] | null) => (ids ?? []).flatMap((id) => names.get(id) ?? []);

  const byNumber = new Map(row.teamRubbers.map((r) => [r.number, r]));
  const { states } = tieScore(row.teamRubbers, preset.rubbers.length, { tieOfficial: tie.status === 'OFFICIAL' });
  const rubbers = preset.rubbers.map((template, index) => {
    const number = index + 1;
    const rubber = byNumber.get(number);
    const games = rubber ? toGames(rubber.games) : [];
    const totals = rubber ? publicGameTotals({ status: rubber.status, games1: rubber.games1, games2: rubber.games2, games }, format) : { games1: null, games2: null };
    const slots = rubberSlots(preset, number, abcSide);
    const ids = started ? rubberPlayerIds(preset, lineupRows, number, abcSide) : { side1: null, side2: null };
    return {
      number,
      kind: template.kind,
      side1Slots: slots.side1,
      side2Slots: slots.side2,
      side1Players: named(ids.side1),
      side2Players: named(ids.side2),
      state: states[number] ?? 'SCHEDULED',
      resultType: rubber?.resultType ?? null,
      winnerSide: sideOf(rubber?.winnerSide ?? null),
      ...totals,
      games,
    };
  });

  const slotsOf = (side: 1 | 2, slots: string[]) =>
    slots.flatMap((slot) => {
      const playerId = lineupRows.find((l) => l.side === side && l.slot === slot)?.playerId;
      const player = playerId ? names.get(playerId) : undefined;
      return player ? [{ slot, player }] : [];
    });
  const lineups = started ? { side1: slotsOf(1, sideSlots(preset, 1, abcSide)), side2: slotsOf(2, sideSlots(preset, 2, abcSide)) } : null;
  return { format: preset.code, lineups, rubbers };
}
