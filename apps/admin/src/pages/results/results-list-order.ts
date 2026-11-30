/** Match-day list/grid refresh period while the tab is visible. */
export const RESULTS_REFRESH_MS = 15_000;

/**
 * Sort the results list asks the server for: play order inside one session and table, time order when only one of them
 * is chosen (a table's matches span sessions), match number otherwise. The client never re-sorts.
 */
export function resultsSort(sessionId?: string, tableId?: string): string {
  if (sessionId && tableId) return 'orderInSession:asc';
  if (sessionId || tableId) return 'scheduledAt:asc';
  return 'matchNo:asc';
}
