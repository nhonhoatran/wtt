import type { PublicSubEventSummary } from '@kamito/shared';
import { format, type Dictionary } from '../../i18n/get-dictionary';

const ENTRY_COUNT_KEYS = { SINGLES: 'entriesSingles', DOUBLES: 'entriesDoubles', TEAM: 'entriesTeams' } as const;

/** "{n} VĐV" / "{n} cặp" / "{n} đội" by the kind of the sub-event. */
export const entryCountLabel = (kind: PublicSubEventSummary['competitorKind'], n: number, t: Dictionary['event']['overview']): string =>
  format(t[ENTRY_COUNT_KEYS[kind]], { n });
