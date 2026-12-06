/**
 * Output contract of the engine. Everything is plain data so the API layer can persist it as-is:
 * matchNo is allocated by the database later, so matches reference each other by
 * (scopeKey, roundNumber, orderInRound) -- both 1-based.
 */

export type PositionSource = 'ENTRY' | 'BYE' | 'QUALIFIER' | 'GROUP_PLACE' | 'BEST_PLACED';

/** Placeholder that a bracket position or a match side waits for. */
export type PlaceholderRef =
  | { type: 'QUALIFIER'; index: number }
  | { type: 'GROUP_PLACE'; group: string; place: number }
  | { type: 'BEST_PLACED'; place: number; index: number };

export type SideSource =
  | PlaceholderRef
  | { type: 'WINNER_OF'; scopeKey: string; roundNumber: number; orderInRound: number }
  | { type: 'LOSER_OF'; scopeKey: string; roundNumber: number; orderInRound: number };

export interface DrawEntry {
  id: string;
  /** Null/undefined = unseeded. Withdrawn entries may carry null. */
  seed?: number | null;
  pointsAtEntry?: number | null;
  /** Unit registered for the sub-event; null/undefined = none (never collides). */
  unitId?: string | null;
}

/** GROUP draws: POT_ORDER = pots by strength (original); SNAKE = ITTF snake with a lottery inside each seed tier. */
export type GroupSeedingMode = 'POT_ORDER' | 'SNAKE';

/** One slot of a knockout section; positions are 1..size. */
export interface BracketPositionData {
  section: number;
  position: number;
  source: PositionSource;
  entryId?: string;
  sourceRef?: PlaceholderRef;
}

export type RoundStyle = 'MAIN' | 'QUALIFYING';

export interface RoundData {
  /** 'S1'..'Sk' for knockout sections, 'G-A' for groups. */
  scopeKey: string;
  section: number;
  number: number;
  /** R64..R16, QF, SF, F | QF-1 (section final), QF-2.. | GR1.. */
  code: string;
}

export interface MatchTarget {
  roundNumber: number;
  orderInRound: number;
  side: 1 | 2;
}

export interface MatchData {
  scopeKey: string;
  roundNumber: number;
  orderInRound: number;
  section: number;
  /** Set for round-robin matches. */
  groupCode?: string;
  side1EntryId?: string;
  side2EntryId?: string;
  /** Null when the side is a concrete entry or a BYE. */
  side1Source: SideSource | null;
  side2Source: SideSource | null;
  next?: MatchTarget;
  /** Semifinal of a draw with a third-place match. */
  loserNext?: MatchTarget;
  /** BYE matches are born finished: status OFFICIAL, resultType BYE, winner already advanced. */
  bye?: { winnerSide: 1 | 2 };
  status: 'SCHEDULED' | 'OFFICIAL';
}

export interface KnockoutStructure {
  rounds: RoundData[];
  matches: MatchData[];
}

export interface KnockoutDraw extends KnockoutStructure {
  size: number;
  byeCount: number;
  positions: BracketPositionData[];
  /** Only when a seed was pinned outside the slots the seeding pattern allows it. */
  warnings?: KnockoutDrawWarning[];
  /** Only with unit separation: sum over same-unit pairs of 4^(rounds - meeting round); lower = units meet later. */
  unitCost?: number;
}

export type KnockoutDrawWarning = 'PIN_OFF_PATTERN';

/** A seed placed before the draw: on a bracket position (MAIN) or into a group (GROUP, snake seeding only). */
export type SeedPin = { entryId: string; position: number } | { entryId: string; group: string };
export type PositionPin = Extract<SeedPin, { position: number }>;
export type GroupPin = Extract<SeedPin, { group: string }>;

export type DrawParamsErrorCode =
  | 'INVALID_SIZE'
  | 'INVALID_SEED'
  | 'INVALID_PARAMS'
  | 'NOT_ENOUGH_ENTRIES'
  | 'BYE_VS_BYE'
  | 'QUALIFIER_VS_BYE'
  | 'CANNOT_PLACE'
  | 'INVALID_PLACEHOLDER_FILL'
  | 'WITHDRAWAL_POLICY_MISSING'
  | 'INVALID_MATCH_DATA'
  | 'INVALID_PIN';

/** Stable machine-readable context of a draw-parameter failure; the message stays free text. */
export interface DrawParamsErrorDetails {
  /** Group codes that found no free knockout slot (CANNOT_PLACE), sorted. */
  groups?: string[];
  advancePerGroup?: number;
  bestPlacedCount?: number;
  /** INVALID_PIN: the pinned entries at fault, in pin order. */
  pinEntryIds?: string[];
}

/** Thrown for parameters the engine cannot honour; the API maps it to a 4xx. */
export class DrawParamsError extends Error {
  constructor(
    readonly code: DrawParamsErrorCode,
    message: string,
    readonly details: DrawParamsErrorDetails = {},
  ) {
    super(message);
    this.name = 'DrawParamsError';
  }
}
