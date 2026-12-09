import type { PublicCoded, PublicImage, PublicNamed } from './public-event-contract.js';
import type { PublicMatchCard } from './public-competition-contract.js';

/** Public labels only; a private, inactive or merged player has no profile link. */
export interface PublicRankingPlayer extends PublicNamed {
  slug: string | null;
  club: string | null;
  photo: PublicImage | null;
}

export interface PublicRankingListInfo extends PublicCoded {
  competitorKind: 'SINGLES' | 'DOUBLES';
  genderRule: 'MEN' | 'WOMEN' | 'MIXED' | 'OPEN';
  category: PublicCoded | null;
  /** Unit ranking table is on for this list (06a). */
  hasUnitTable: boolean;
  /** Method of the snapshot shown (the list's own when nothing is published yet); 09b. */
  method: 'PLACEMENT' | 'ELO';
  /** Frozen ELO parameters of that snapshot; null for PLACEMENT. */
  elo: { k: number; initialRating: number } | null;
}

/** Frozen points; event labels are redacted when their event is no longer public. */
export interface PublicPointsBreakdown {
  eventSlug: string | null;
  eventName: string | null;
  eventNameEn: string | null;
  eventTypeCode: string | null;
  stageCode: string | null;
  points: number;
  earnedAt: string;
  expiresAt: string;
  /** ELO items only: rated matches and wins in that event (09b). */
  matches?: number;
  wins?: number;
}

export interface PublicRankingRow {
  rank: number;
  previousRank: number | null;
  movement: number | null;
  points: number;
  resultsCounted: number;
  player: PublicRankingPlayer;
  breakdown: PublicPointsBreakdown[];
}

export interface PublicRankingTop {
  list: PublicRankingListInfo;
  asOfDate: string | null;
  publishedAt: string | null;
  items: PublicRankingRow[];
}

export interface PublicRankingOverview {
  topN: number;
  items: PublicRankingTop[];
}

export interface PublicRankingList extends PublicRankingTop {
  page: number;
  pageSize: number;
  total: number;
  clubs: string[];
}

export interface PublicPlayerRank {
  list: PublicRankingListInfo;
  rank: number;
  points: number;
  movement: number | null;
  asOfDate: string;
}

export interface PublicPlayerListItem extends PublicRankingPlayer {
  slug: string;
  gender: 'MALE' | 'FEMALE';
  ranks: PublicPlayerRank[];
}

export interface PublicPlayerList {
  items: PublicPlayerListItem[];
  page: number;
  pageSize: number;
  total: number;
  clubs: string[];
}

export interface PublicPlayerEvent extends PublicNamed {
  slug: string;
  startDate: string;
  endDate: string;
}

/** Unit of a public profile; no internal id, no admin notes. */
export interface PublicUnit {
  code: string;
  name: string;
  nameEn: string | null;
}

export interface PublicPlayerUnitStint {
  unit: PublicUnit;
  fromDate: string;
  toDate: string | null;
}

export interface PublicPlayerProfile extends PublicPlayerListItem {
  noindex: boolean;
  countryCode: string;
  handedness: 'LEFT' | 'RIGHT' | null;
  age: number | null;
  bio: string | null;
  bioEn: string | null;
  events: PublicPlayerEvent[];
  /** Wins and losses over the same match set as the player's results list. */
  record: { wins: number; losses: number };
  /** Current unit (open stint); null when the player has none. */
  unit: PublicUnit | null;
  /** Newest first. */
  unitHistory: PublicPlayerUnitStint[];
}

export interface PublicPlayerRedirect {
  /** Target slug, never an arbitrary URL. The public page returns HTTP 301. */
  redirectTo: string;
}

export interface PublicPlayerResult extends PublicMatchCard {
  event: PublicNamed & { slug: string; timezone: string };
  officialAt: string | null;
}

export interface PublicPlayerResults {
  items: PublicPlayerResult[];
  page: number;
  pageSize: number;
  total: number;
}

/** LIVE and next scheduled public matches of one player, LIVE first (max 3). */
export interface PublicPlayerUpcoming {
  items: PublicPlayerResult[];
}

export interface PublicEventRankingPoints {
  items: {
    subEvent: PublicCoded;
    list: PublicRankingListInfo;
    rules: {
      drawKind: 'MAIN' | 'QUALIFYING' | 'GROUP';
      stageCode: string;
      points: number;
      effectiveFrom: string;
    }[];
  }[];
}

export interface PublicUnitRankingContributor {
  player: PublicRankingPlayer;
  points: number;
  results: number;
  /** False when the unit rule (top N) leaves this player out of the unit total. */
  counted: boolean;
}

export interface PublicUnitRankingRow {
  rank: number;
  previousRank: number | null;
  movement: number | null;
  points: number;
  playersCounted: number;
  unit: PublicUnit;
  unitKind: 'PROVINCE' | 'SECTOR' | 'CLUB';
  /** Best players first; capped per unit. */
  contributors: PublicUnitRankingContributor[];
  /** Contributors of this unit not listed because of the cap. */
  hiddenContributors: number;
}

export interface PublicUnitRankingList extends Omit<PublicRankingTop, 'items'> {
  items: PublicUnitRankingRow[];
  page: number;
  pageSize: number;
  total: number;
  aggregation: 'ALL' | 'TOP_N';
  topN: number | null;
  /** Other rule options, frozen on the snapshot (06a + phase 08). */
  unitKind: 'PROVINCE' | 'SECTOR' | 'CLUB' | null;
  pairCounting: 'PER_PLAYER' | 'ONCE_PER_UNIT';
  kindFallback: boolean;
  includeHidden: boolean;
}
