import type { BestPlacedData } from './best-placed-types';

export type DrawKind = 'MAIN' | 'QUALIFYING' | 'GROUP';
export type DrawStatus = 'DRAFT' | 'PUBLISHED';
/** GROUP draws: pots by strength (original) or ITTF snake with a lottery inside each seed tier. */
export type GroupSeedingMode = 'POT_ORDER' | 'SNAKE';
/** A seed placed before the draw: on a bracket position (MAIN) or into a group (GROUP with SNAKE). */
export type SeedPin = { entryId: string; position: number } | { entryId: string; group: string };

export interface DrawRef {
  id: string;
  kind: DrawKind;
  status: DrawStatus;
  locked: boolean;
  version: number;
}

/** One row of GET /admin/events/:eventId/draws. */
export interface DrawOverviewRow {
  subEventId: string;
  code: string;
  name: string | null;
  format: 'KNOCKOUT' | 'GROUP_KNOCKOUT';
  hasQualifying: boolean;
  draws: DrawRef[];
}

export interface DrawSummary extends DrawRef {
  subEventId: string;
  size: number | null;
  seedCount: number | null;
  qualifierCount: number | null;
  groupCount: number | null;
  advancePerGroup: number | null;
  /** Null (or missing in a cached payload) means none; read it as `?? 0`. */
  bestPlacedCount?: number | null;
  /** GROUP draws; missing in payloads cached before the deploy, read it as POT_ORDER / false. */
  groupSeedingMode?: GroupSeedingMode;
  separateByUnit?: boolean;
  /** Seeds pinned before the draw (null = none) and the MAIN BYE balance; missing in older cached payloads. */
  pins?: SeedPin[] | null;
  balanceByesByHalf?: boolean;
  /** Only returned to roles that may edit draws. */
  randomSeed?: string | number | null;
  publishedAt: string | null;
}

export interface EntryBrief {
  id: string;
  seed: number | null;
  status: string;
  stage: string;
  type: string;
  displayName: string;
  players: { id: string; fullName: string; club: string | null }[];
  /** Unit registered for the sub-event; null or missing = none. */
  unit?: { id: string; code: string; name: string } | null;
}

export type PositionSource = 'ENTRY' | 'BYE' | 'QUALIFIER' | 'GROUP_PLACE' | 'BEST_PLACED';

export interface BracketPosition {
  id: string;
  section: string;
  position: number;
  source: PositionSource;
  /** Set while the seat waits for a placeholder and kept once it is filled from groups / qualifying / best-placed. */
  sourceRef: Extract<SideSource, { type: 'QUALIFIER' | 'GROUP_PLACE' | 'BEST_PLACED' }> | null;
  entry: EntryBrief | null;
}

export interface DrawRound {
  id: string;
  section: string;
  scopeKey: string;
  number: number;
  code: string;
  matchFormatId: string | null;
  matchFormat: { id: string; name: string; bestOf: number; pointsPerGame: number; winBy: number };
  matchFormatSource: 'ROUND' | 'DRAW' | 'SUB_EVENT';
}

export type SideSource =
  | { type: 'WINNER_OF'; matchNo: number }
  | { type: 'LOSER_OF'; matchNo: number }
  | { type: 'QUALIFIER'; index: number }
  | { type: 'GROUP_PLACE'; group: string; place: number }
  | { type: 'BEST_PLACED'; place: number; index: number };

export interface DrawMatch {
  id: string;
  matchNo: number;
  roundId: string;
  scopeKey: string;
  roundNumber: number;
  roundCode: string;
  section: string;
  groupId: string | null;
  orderInRound: number;
  side1: EntryBrief | null;
  side2: EntryBrief | null;
  side1Source: SideSource | null;
  side2Source: SideSource | null;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  resultType: 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED' | 'BYE' | null;
  isVoided: boolean;
}

export interface BracketData extends DrawSummary {
  positions: BracketPosition[];
  rounds: DrawRound[];
  matches: DrawMatch[];
}

export interface GroupStanding {
  entryId: string;
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  rank: number | null;
  qualified: boolean;
  needsManualTiebreak: boolean;
  manualRank: number | null;
  /** Rank decided by the automatic lot. */
  byLot?: boolean;
}

export interface GroupRecord {
  id: string;
  code: string;
  order: number;
  version: number;
  members: { entryId: string; slot: number; entry: EntryBrief }[];
  standings: GroupStanding[];
  matches: DrawMatch[];
}

export interface GroupsData extends DrawSummary {
  groups: GroupRecord[];
  /** Null without best-placed seats; missing in payloads cached before the deploy. */
  bestPlaced?: BestPlacedData | null;
}

export interface DrawParams {
  kind: DrawKind;
  entryCount: number;
  seedCount: number | null;
  qualifierCount: number | null;
  groupCount: number | null;
  groupSize: number | null;
  advancePerGroup: number | null;
  bestPlacedCount?: number | null;
  /** GROUP only; null on other draws. */
  groupSeedingMode?: GroupSeedingMode | null;
  separateByUnit?: boolean;
  pins?: SeedPin[] | null;
  /** MAIN (not group-fed) only. */
  balanceByesByHalf?: boolean;
  /** The MAIN draw reads it from the sub-event; set on MAIN previews only. */
  thirdPlaceMatch?: boolean;
}

/** GROUP preview: how well entries of one unit can be kept in different groups. */
export interface UnitOutlook {
  total: number;
  withUnit: number;
  floor: number;
  crowded: { code: string; name: string; count: number }[];
}

export interface DrawPreview {
  size: number | null;
  byeCount: number;
  seedCount: number;
  qualifierSlots: number;
  groupCount: number | null;
  sectionSizes: number[];
  params: DrawParams;
  defaults: { seedPercent: number; groupSize: number; advancePerGroup: number; bestPlacedCount?: number };
  existingDraw: { id: string; status: DrawStatus; version: number } | null;
  unitOutlook?: UnitOutlook;
}

export type DrawPreviewBody = Partial<Omit<DrawParams, 'entryCount'>> & { kind: DrawKind };

export interface Impact {
  type: 'WALKOVER' | 'VOID_MATCH' | 'REPLACE_SIDE' | 'STANDINGS_RECOMPUTE' | 'UNPUBLISH';
  matchId?: string;
  matchNo?: number;
  roundCode?: string;
  beneficiary?: EntryBrief;
  removed?: EntryBrief;
  added?: EntryBrief;
  groupCode?: string;
}

export interface DryRunResult {
  allowed: boolean;
  blockedCode?: string;
  impacts: Impact[];
}
