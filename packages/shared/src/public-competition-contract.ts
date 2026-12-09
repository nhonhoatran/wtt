import type { SportCode } from './sport-terminology.js';
import type { PublicCoded, PublicNamed } from './public-event-contract.js';
import type { PublicDrawKind, PublicGame, PublicPlayerName, PublicSide, PublicSideSource, PublicTable, PublicTeamName } from './public-bracket-contract.js';
import type { PublicMatchState } from './public-event-contract.js';
import type { ResultType } from './team-contract.js';
import type { TeamTieFormatCode } from './team-tie-formats.js';
import type { MatchForecast } from './schedule-forecast-contract.js';
import type { RubberState } from './team-tie-score.js';

export interface PublicMatchContext {
  subEvent: PublicCoded;
  drawKind: PublicDrawKind | 'GROUP';
  round: { code: string; number: number };
  groupCode: string | null;
}

export interface PublicMatchCard extends PublicMatchContext {
  matchNo: number;
  status: 'SCHEDULED' | 'LIVE' | 'OFFICIAL';
  resultType: 'NORMAL' | 'WALKOVER' | 'RETIRED' | 'DISQUALIFIED' | null;
  winnerSide: 1 | 2 | null;
  /** Games won: official total when OFFICIAL, finished games so far when LIVE, null before start. */
  games1: number | null;
  games2: number | null;
  scheduledAt: string | null;
  table: PublicTable | null;
  side1: PublicSide | null;
  side2: PublicSide | null;
  side1Source: PublicSideSource | null;
  side2Source: PublicSideSource | null;
  games: PublicGame[];
  /** Result cancelled by a withdrawal (VOID_ALL_RESULTS); shown as history, not counted in standings. */
  voided: boolean;
  /** A desk-set stream link exists (the link itself is on the match page). Absent when none. */
  hasStream?: boolean;
  /** Expected start of a SCHEDULED match today; present only while `schedule.liveForecast` is on. `scheduledAt` itself never changes. */
  forecast?: MatchForecast;
}

/** Livestream or replay link of one match; `embed` is null for link-only hosts (TikTok). */
export interface PublicMatchStream {
  url: string;
  label: string | null;
  embed: { provider: 'youtube' | 'facebook'; embedId: string } | null;
}

export interface PublicMatchList {
  state: PublicMatchState;
  items: PublicMatchCard[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PublicMatchDetail extends PublicMatchCard {
  /** sport absent (older cached JSON) = table tennis. */
  event: PublicNamed & { slug: string; timezone: string; sport?: SportCode };
  startedAt: string | null;
  officialAt: string | null;
  session: { code: string; name: string | null; nameEn: string | null } | null;
  /** Team ties only; null for singles and doubles. */
  tie: PublicTie | null;
  /** Absent or null: nothing to show. */
  stream?: PublicMatchStream | null;
}

/** One rubber of a tie; players stay empty until the tie starts (line-ups are not published before). */
export interface PublicTieRubber {
  number: number;
  kind: 'SINGLES' | 'DOUBLES';
  side1Slots: string[];
  side2Slots: string[];
  side1Players: PublicPlayerName[];
  side2Players: PublicPlayerName[];
  state: RubberState;
  resultType: ResultType | null;
  winnerSide: 1 | 2 | null;
  games1: number | null;
  games2: number | null;
  games: PublicGame[];
}

export interface PublicTie {
  format: TeamTieFormatCode;
  /** Null until the tie starts. */
  lineups: { side1: { slot: string; player: PublicPlayerName }[]; side2: { slot: string; player: PublicPlayerName }[] } | null;
  rubbers: PublicTieRubber[];
}

export interface PublicGroupStandingRow {
  rank: number | null;
  side: PublicSide;
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  /** Team events: rubbers won/lost across ties; 0 for singles and doubles. */
  rubbersFor: number;
  rubbersAgainst: number;
  qualified: boolean;
  /** Rank settled by the automatic lot (the group still tied after every criterion). */
  byLot: boolean;
}

export interface PublicGroup {
  code: string;
  standings: PublicGroupStandingRow[];
  matches: PublicMatchCard[];
}

export interface PublicBestPlacedRow {
  rank: number;
  group: string;
  side: PublicSide;
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  qualified: boolean;
  byLot: boolean;
}

export interface PublicBestPlaced {
  place: number;
  slots: number;
  final: boolean;
  rows: PublicBestPlacedRow[];
}

export interface PublicGroups {
  event: PublicNamed & { slug: string; timezone: string };
  subEvent: PublicCoded;
  groups: PublicGroup[];
  bestPlaced: PublicBestPlaced | null;
}

export const PUBLIC_ENTRY_STAGES = { main: 'MAIN', qualifying: 'QUALIFYING' } as const;
export type PublicEntryStageParam = keyof typeof PUBLIC_ENTRY_STAGES;

/** A team item carries `roster` only while the entries-roster display switch is on. */
export type PublicEntryItem = PublicSide & { roster?: PublicPlayerName[] };

export interface PublicEntryList {
  subEvent: PublicCoded;
  stage: (typeof PUBLIC_ENTRY_STAGES)[PublicEntryStageParam];
  /** Stages that have at least one confirmed entry. */
  stages: (typeof PUBLIC_ENTRY_STAGES)[PublicEntryStageParam][];
  items: PublicEntryItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PublicStripItem extends PublicMatchCard {
  event: PublicNamed & { slug: string };
}

export interface PublicResultsStrip {
  items: PublicStripItem[];
}

/** GET team page: the team, its sub-event, members (captain flagged) and its ties. */
export interface PublicTeamPage {
  team: PublicTeamName;
  subEvent: { code: string; name: string; nameEn: string | null };
  members: (PublicPlayerName & { isCaptain: boolean })[];
  ties: PublicMatchCard[];
}
