import { z } from 'zod';

/**
 * Team tie presets (W7). A sub-event stores one code in SubEvent.teamFormat; each rubber of a tie
 * takes its players from the tie's line-up (slot -> player per side) through the preset's slots.
 * Side 1 uses letters A/B/C, side 2 X/Y/Z; D1/D2 name a free doubles pair picked from any members.
 */
export const TEAM_TIE_FORMAT_CODES = ['FIVE_SINGLES', 'FOUR_SINGLES_ONE_DOUBLES', 'DOUBLES_FIRST_FOUR_SINGLES', 'SINGLES_DOUBLES_SINGLES'] as const;
export type TeamTieFormatCode = (typeof TEAM_TIE_FORMAT_CODES)[number];

export type RubberTemplate =
  | { kind: 'SINGLES'; side1: [string]; side2: [string] }
  | { kind: 'DOUBLES'; side1: [string, string]; side2: [string, string] };

export interface TeamTieFormat {
  code: TeamTieFormatCode;
  label: string;
  labelEn: string;
  short: string;
  /** Roster limits per team. */
  minPlayers: number;
  maxPlayers: number;
  side1Slots: string[];
  side2Slots: string[];
  /** In playing order; rubber number = index + 1. */
  rubbers: RubberTemplate[];
}

const single = (side1: string, side2: string): RubberTemplate => ({ kind: 'SINGLES', side1: [side1], side2: [side2] });
const double = (side1: [string, string], side2: [string, string]): RubberTemplate => ({ kind: 'DOUBLES', side1, side2 });
const FREE_DOUBLES = double(['D1', 'D2'], ['D1', 'D2']);

export const TEAM_TIE_FORMATS: Record<TeamTieFormatCode, TeamTieFormat> = {
  FIVE_SINGLES: {
    code: 'FIVE_SINGLES',
    label: '5 trận đơn (A-X, B-Y, C-Z, A-Y, B-X)',
    labelEn: '5 singles (A-X, B-Y, C-Z, A-Y, B-X)',
    short: '5 đơn',
    minPlayers: 3,
    maxPlayers: 5,
    side1Slots: ['A', 'B', 'C'],
    side2Slots: ['X', 'Y', 'Z'],
    rubbers: [single('A', 'X'), single('B', 'Y'), single('C', 'Z'), single('A', 'Y'), single('B', 'X')],
  },
  FOUR_SINGLES_ONE_DOUBLES: {
    code: 'FOUR_SINGLES_ONE_DOUBLES',
    label: '4 đơn 1 đôi (A-X, B-Y, đôi, A-Y, B-X)',
    labelEn: '4 singles + 1 doubles (A-X, B-Y, doubles, A-Y, B-X)',
    short: '4 đơn 1 đôi',
    minPlayers: 2,
    maxPlayers: 4,
    side1Slots: ['A', 'B', 'D1', 'D2'],
    side2Slots: ['X', 'Y', 'D1', 'D2'],
    rubbers: [single('A', 'X'), single('B', 'Y'), FREE_DOUBLES, single('A', 'Y'), single('B', 'X')],
  },
  DOUBLES_FIRST_FOUR_SINGLES: {
    code: 'DOUBLES_FIRST_FOUR_SINGLES',
    label: 'Đôi trước, 4 đơn (BC-YZ, A-X, C-Z, A-Y, B-X)',
    labelEn: 'Doubles first, 4 singles (BC-YZ, A-X, C-Z, A-Y, B-X)',
    short: 'Đôi trước',
    minPlayers: 3,
    maxPlayers: 4,
    side1Slots: ['A', 'B', 'C'],
    side2Slots: ['X', 'Y', 'Z'],
    rubbers: [double(['B', 'C'], ['Y', 'Z']), single('A', 'X'), single('C', 'Z'), single('A', 'Y'), single('B', 'X')],
  },
  SINGLES_DOUBLES_SINGLES: {
    code: 'SINGLES_DOUBLES_SINGLES',
    label: '3 trận: đơn, đôi, đơn (A-X, đôi, B-Y)',
    labelEn: '3 rubbers: singles, doubles, singles (A-X, doubles, B-Y)',
    short: 'Đơn - đôi - đơn',
    minPlayers: 2,
    maxPlayers: 3,
    side1Slots: ['A', 'B', 'D1', 'D2'],
    side2Slots: ['X', 'Y', 'D1', 'D2'],
    rubbers: [single('A', 'X'), FREE_DOUBLES, single('B', 'Y')],
  },
};

export const teamTieFormatSchema = z.enum(TEAM_TIE_FORMAT_CODES);

export type TieSide = 1 | 2;
export interface TieLineupRow {
  side: TieSide;
  slot: string;
  playerId: string;
}

function rubberAt(format: TeamTieFormat, number: number): RubberTemplate {
  const rubber = Number.isInteger(number) ? format.rubbers[number - 1] : undefined;
  if (!rubber) throw new RangeError(`Rubber ${number} is not part of ${format.code}`);
  return rubber;
}

/** Match side that plays A-B-C (side 1 unless the teams drew lots for it). */
export type AbcSide = 1 | 2;

/** Upper bound of SubEvent.teamRosterMax (the preset maxPlayers is the default). */
export const TEAM_ROSTER_MAX_LIMIT = 8;

/** Roster maximum of a team: the sub-event override when set, else the preset maximum. */
export function effectiveRosterMax(format: TeamTieFormat, override: number | null | undefined): number {
  return override ?? format.maxPlayers;
}

/** Slot names `side` may use in a line-up when `abcSide` plays A-B-C. */
export function sideSlots(format: TeamTieFormat, side: TieSide, abcSide: AbcSide = 1): string[] {
  return [...(side === abcSide ? format.side1Slots : format.side2Slots)];
}

/** Slots each match side plays in rubber `number` (1-based); `abcSide` 2 swaps the template sides. */
export function rubberSlots(format: TeamTieFormat, number: number, abcSide: AbcSide = 1): { side1: string[]; side2: string[] } {
  const rubber = rubberAt(format, number);
  const abc = [...rubber.side1];
  const xyz = [...rubber.side2];
  return abcSide === 1 ? { side1: abc, side2: xyz } : { side1: xyz, side2: abc };
}

/** Player ids per side for rubber `number`; a side is null while any of its slots is not set. */
export function rubberPlayerIds(
  format: TeamTieFormat,
  lineup: readonly TieLineupRow[],
  number: number,
  abcSide: AbcSide = 1,
): { side1: string[] | null; side2: string[] | null } {
  const slots = rubberSlots(format, number, abcSide);
  const resolve = (side: TieSide, wanted: string[]) => {
    const ids = wanted.map((slot) => lineup.find((row) => row.side === side && row.slot === slot)?.playerId);
    return ids.every((id): id is string => typeof id === 'string' && id.length > 0) ? ids : null;
  };
  return { side1: resolve(1, slots.side1), side2: resolve(2, slots.side2) };
}

/** Rubber numbers that use `slot` on `side`; the slot locks once the first of them starts. */
export function slotsUsedBy(format: TeamTieFormat, side: TieSide, slot: string, abcSide: AbcSide = 1): number[] {
  const numbers: number[] = [];
  format.rubbers.forEach((_rubber, index) => {
    const slots = rubberSlots(format, index + 1, abcSide)[side === 1 ? 'side1' : 'side2'];
    if (slots.includes(slot)) numbers.push(index + 1);
  });
  return numbers;
}
