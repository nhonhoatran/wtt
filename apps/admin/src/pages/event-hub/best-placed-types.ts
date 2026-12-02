/** One row of the cross-group ranking of the next place after those who advance. */
export interface BestPlacedRow {
  rank: number;
  group: string;
  entryId: string;
  played: number;
  won: number;
  lost: number;
  matchPoints: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  qualified: boolean;
  /** Ordered by an automatic lot; only set once the ranking is final. */
  byLot: boolean;
}

export interface BestPlacedData {
  place: number;
  slots: number;
  final: boolean;
  /** Empty until every group has a computed candidate. */
  rows: BestPlacedRow[];
}
