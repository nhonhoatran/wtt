import type { IdentityKeys } from '@kamito/shared/player-identity-crypto';
import type { Gender } from './import-row-types.js';
import type { PlayerIndex } from './player-matcher.js';

export type PlayerRowAction = 'CREATE_PLAYER' | 'LINK_PLAYER' | 'NEEDS_CONFIRM';

/** What ImportRow.data holds for kind PLAYERS: no CCCD, birth date, phone or email (only last4 + hash for dedupe). */
export interface PlayerRowData {
  code: string | null;
  fullName: string;
  gender: Gender | null;
  birthYear: number | null;
  unitCode: string | null;
  unitId: string | null;
  cccdLast4: string | null;
  cccdHash: string | null;
  /** Same shape the decision endpoint reads for entry rows: one slot. */
  players: Array<{ slot: 1; action: PlayerRowAction; playerId: string | null; playerCode: string | null; newPlayerKey: string | null }>;
}

export interface EvaluatedPlayerRow {
  rowNo: number;
  status: 'VALID' | 'ERROR' | 'NEEDS_CONFIRM';
  plannedAction: 'CREATE_PLAYER' | 'UPDATE_PLAYER';
  data: PlayerRowData;
  messages: string[];
  candidates: Record<string, string[]>;
}

/** In-memory write plan of a VALID row; the plaintext values never reach the database rows of the import. */
export interface PlayerWritePlan {
  playerId: string | null;
  fullName: string;
  gender: Gender;
  birthDate: string;
  birthYear: number;
  phone: string | null;
  email: string | null;
  cccd: string | null;
  cccdHash: string | null;
  unitId: string | null;
}

export interface PlayerEvaluation {
  row: EvaluatedPlayerRow;
  plan: PlayerWritePlan | null;
}

export interface KnownIdentityHolder {
  playerId: string;
  code: string;
  normalizedName: string;
}

export interface OpenStint {
  unitId: string;
  unitName: string;
}

/** Everything the evaluator needs from the database; loaded per validation run or per commit batch. */
export interface PlayerImportContext {
  keys: IdentityKeys | null;
  index: PlayerIndex;
  today: Date;
  identityByHash: Map<string, KnownIdentityHolder>;
  playersWithIdentity: Set<string>;
  unitsByCode: Map<string, string>;
  inactiveUnitCodes: Set<string>;
  openStints: Map<string, OpenStint>;
}
