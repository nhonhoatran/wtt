import { z } from 'zod';
import type { UserRoleName } from './user-role.js';

/** Who umpires a match: `MATCH` = chosen for the match, `TABLE` = inherited from the table of its session. */
export interface MatchUmpireView {
  id: string;
  name: string;
  source: 'MATCH' | 'TABLE';
}

/** Lookup row for pickers; carries no email. */
export interface OfficialOption {
  id: string;
  name: string;
  role: UserRoleName;
}

/** `null` clears the umpire. */
export const setUmpireBody = z.object({ userId: z.string().min(1).nullable() });
export type SetUmpireBody = z.infer<typeof setUmpireBody>;
