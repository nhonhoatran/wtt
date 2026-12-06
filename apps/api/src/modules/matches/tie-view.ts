import type { Prisma } from '@kamito/db';
import {
  type AbcSide,
  rubberPlayerIds,
  rubberSlots,
  sideSlots,
  slotsUsedBy,
  tieMajority,
  tieScore,
  type ResultType,
  type RubberView,
  type TeamMemberView,
  type TeamTieFormat,
  type TieLineupRow,
  type TieSide,
  type TieView,
} from '@kamito/shared';
import { tieFormatOf } from '../public-competition/public-live-games.js';
import { TEAM_SELECT, toTeamView } from '../teams/team-view.js';

type Client = Pick<Prisma.TransactionClient, 'match'>;
type Game = { score1: number; score2: number };

export interface TieViewRubberRow {
  number: number;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  resultType: ResultType | null;
  winnerSide: number | null;
  games1: number | null;
  games2: number | null;
  games: Prisma.JsonValue;
}

export interface TieViewInput {
  preset: TeamTieFormat;
  /** The tie itself is OFFICIAL: rubbers left unplayed are NOT_PLAYED even without a majority (whole-team walkover). */
  tieOfficial: boolean;
  rubbers: TieViewRubberRow[];
  lineup: (TieLineupRow & { name: string })[];
  rosters: { side1: TeamMemberView[]; side2: TeamMemberView[] };
  /** SubEvent.teamSideByLot; absent = false. */
  sideByLot?: boolean;
  /** Match.teamAbcSide: the side that plays A-B-C; absent or null = side 1. */
  abcSide?: number | null;
}

const isInt = (value: unknown): value is number => Number.isInteger(value);

/** Stored rubber games are JSON `[{ score1, score2 }]`; anything else is dropped. */
export function rubberGames(raw: Prisma.JsonValue): Game[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((g) => (g && typeof g === 'object' && !Array.isArray(g) && isInt(g.score1) && isInt(g.score2) ? [{ score1: g.score1, score2: g.score2 }] : []));
}

const sideOf = (value: number | null): 1 | 2 | null => (value === 1 || value === 2 ? value : null);

/** Slots of `side` used by a rubber that has left SCHEDULED: their players can no longer change. */
export function lockedSlotsOf(
  preset: TeamTieFormat,
  rubbers: readonly Pick<TieViewRubberRow, 'number' | 'status'>[],
  side: TieSide,
  abcSide: AbcSide = 1,
): string[] {
  const started = new Set(rubbers.filter((r) => r.status !== 'SCHEDULED').map((r) => r.number));
  return sideSlots(preset, side, abcSide).filter((slot) => slotsUsedBy(preset, side, slot, abcSide).some((number) => started.has(number)));
}

/** Admin view of a tie: line-ups (slot -> player id), locked slots, rosters and every rubber of the preset (a missing row is SCHEDULED). */
export function toTieView({ preset, tieOfficial, rubbers, lineup, rosters, sideByLot = false, abcSide: lot = null }: TieViewInput): TieView {
  const abcSide: AbcSide = lot === 2 ? 2 : 1;
  const score = tieScore(rubbers, preset.rubbers.length, { tieOfficial });
  const byNumber = new Map(rubbers.map((r) => [r.number, r]));
  const names = new Map(lineup.map((l) => [l.playerId, l.name]));
  const named = (ids: string[] | null) => (ids ?? []).map((id) => ({ id, name: names.get(id) ?? '' }));
  const sideLineup = (side: TieSide) => Object.fromEntries(lineup.filter((l) => l.side === side).map((l) => [l.slot, l.playerId]));

  const views: RubberView[] = preset.rubbers.map((template, index) => {
    const number = index + 1;
    const row = byNumber.get(number);
    const players = rubberPlayerIds(preset, lineup, number, abcSide);
    const slots = rubberSlots(preset, number, abcSide);
    return {
      number,
      kind: template.kind,
      side1Slots: slots.side1,
      side2Slots: slots.side2,
      side1Players: named(players.side1),
      side2Players: named(players.side2),
      state: score.states[number] ?? 'SCHEDULED',
      resultType: row?.resultType ?? null,
      winnerSide: sideOf(row?.winnerSide ?? null),
      games1: row?.games1 ?? null,
      games2: row?.games2 ?? null,
      games: row ? rubberGames(row.games) : [],
    };
  });
  return {
    format: preset.code,
    majority: tieMajority(preset.rubbers.length),
    score1: score.score1,
    score2: score.score2,
    nextRubber: score.nextRubber,
    lineup: { side1: sideLineup(1), side2: sideLineup(2) },
    lockedSlots: { side1: lockedSlotsOf(preset, rubbers, 1, abcSide), side2: lockedSlotsOf(preset, rubbers, 2, abcSide) },
    rosters,
    rubbers: views,
    abcSide,
    sideByLot,
    sidesLocked: lineup.length > 0,
    sidesPending: sideByLot && lot === null,
  };
}

const SIDE_TEAM = { select: { id: true, competitor: { select: { team: { select: TEAM_SELECT } } } } } as const;

const TIE_SELECT = {
  status: true,
  teamAbcSide: true,
  teamRubbers: { orderBy: { number: 'asc' }, select: { number: true, status: true, resultType: true, winnerSide: true, games1: true, games2: true, games: true } },
  teamLineups: { select: { side: true, slot: true, playerId: true, player: { select: { fullName: true } } } },
  side1Entry: SIDE_TEAM,
  side2Entry: SIDE_TEAM,
} satisfies Prisma.MatchSelect;

/** The tie view of a match in one query (plus relation batches), or null when the match is not a tie. */
export async function loadTieView(client: Client, m: { id: string; subEvent: { teamFormat: string | null; teamSideByLot?: boolean } }): Promise<TieView | null> {
  const preset = tieFormatOf(m.subEvent.teamFormat);
  if (!preset) return null;
  const row = await client.match.findUnique({ where: { id: m.id }, select: TIE_SELECT });
  if (!row) return null;
  const roster = (entry: typeof row.side1Entry) => (entry?.competitor.team ? toTeamView(entry.competitor.team, entry.id).members : []);
  const lineup = row.teamLineups.flatMap((l) => (l.side === 1 || l.side === 2 ? [{ side: l.side as TieSide, slot: l.slot, playerId: l.playerId, name: l.player.fullName }] : []));
  return toTieView({
    preset,
    tieOfficial: row.status === 'OFFICIAL',
    rubbers: row.teamRubbers,
    lineup,
    rosters: { side1: roster(row.side1Entry), side2: roster(row.side2Entry) },
    sideByLot: m.subEvent.teamSideByLot ?? false,
    abcSide: row.teamAbcSide,
  });
}
