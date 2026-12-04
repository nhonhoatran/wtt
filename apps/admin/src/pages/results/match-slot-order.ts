import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import { firstOpenMatch, type MatchListItem } from './match-types';

interface NextOnTableQuery {
  eventId: string;
  tableId: string;
  sessionId?: string;
  pageSize: number;
}

/** The next playable match on the table that just finished one, or undefined when that table has none left. */
export async function nextOnTable({ eventId, tableId, sessionId, pageSize }: NextOnTableQuery): Promise<MatchListItem | undefined> {
  const url = adminListUrl(`/admin/events/${eventId}/matches`, { page: 1, pageSize, sort: 'scheduledAt:asc', filters: { status: 'OPEN', tableId, sessionId } });
  const { data } = await apiFetch<{ data: MatchListItem[] }>(url);
  return firstOpenMatch(data);
}
