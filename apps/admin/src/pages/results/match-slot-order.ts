import { apiFetch } from '../../api/http-client';
import { firstOpenMatch, type MatchListItem } from './match-types';

interface NextOnTableQuery {
  eventId: string;
  tableId: string;
  sessionId?: string;
  pageSize: number;
}

/** The next playable match on the table that just finished one, or undefined when that table has none left. */
export async function nextOnTable({ eventId, tableId, sessionId, pageSize }: NextOnTableQuery): Promise<MatchListItem | undefined> {
  const params = new URLSearchParams({ page: '1', pageSize: String(pageSize), sort: 'scheduledAt:asc', 'filter[status]': 'OPEN', 'filter[tableId]': tableId });
  if (sessionId) params.set('filter[sessionId]', sessionId);
  const { data } = await apiFetch<{ data: MatchListItem[] }>(`/admin/events/${eventId}/matches?${params}`);
  return firstOpenMatch(data);
}
