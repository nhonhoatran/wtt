import { useStoredChoice } from '../../components/stored-choice';
import { STATUS_FILTER_OPTIONS, type MatchStatusFilter } from './match-types';

const STATUS_STORAGE_KEY = 'kamito.admin.results.status';
const DEFAULT_STATUS: MatchStatusFilter = 'OPEN';

const isStatus = (value: string): value is MatchStatusFilter => STATUS_FILTER_OPTIONS.some((option) => option.value === value);

/** Status filter of the results list, remembered across visits. */
export const useStoredStatusFilter = (): [MatchStatusFilter, (status: MatchStatusFilter) => void] => useStoredChoice(STATUS_STORAGE_KEY, isStatus, DEFAULT_STATUS);
