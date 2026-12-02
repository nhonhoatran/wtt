import type { MatchStatus, Prisma } from '@kamito/db';
import type { MatchUmpireView } from '@kamito/shared';

type Client = Pick<Prisma.TransactionClient, 'eventSessionTable' | 'user'>;

export interface UmpireMatchRow {
  id: string;
  status: MatchStatus;
  umpireUserId: string | null;
  sessionId: string | null;
  tableId: string | null;
}

/** An OFFICIAL match keeps only the umpire frozen at confirm; any other match falls back to its table. */
const inheritsTable = (row: UmpireMatchRow): row is UmpireMatchRow & { sessionId: string; tableId: string } =>
  row.umpireUserId === null && row.status !== 'OFFICIAL' && row.sessionId !== null && row.tableId !== null;

export type UmpireSource = { id: string; source: MatchUmpireView['source'] } | null;

/** Who umpires each match id, without names (1 query at most): the per-match choice, else the umpire of its table in its session. */
export async function umpireSources(client: Pick<Client, 'eventSessionTable'>, rows: UmpireMatchRow[]): Promise<Map<string, UmpireSource>> {
  const inheriting = rows.filter(inheritsTable);
  const tableUmpire = new Map<string, string>();
  if (inheriting.length > 0) {
    const tables = await client.eventSessionTable.findMany({
      where: {
        umpireUserId: { not: null },
        // One branch per distinct (session, table): a schedule has many matches on the same table.
        OR: [...new Map(inheriting.map(({ sessionId, tableId }) => [`${sessionId}:${tableId}`, { sessionId, tableId }])).values()],
      },
      select: { sessionId: true, tableId: true, umpireUserId: true },
    });
    for (const table of tables) tableUmpire.set(`${table.sessionId}:${table.tableId}`, table.umpireUserId!);
  }

  const sourceOf = (row: UmpireMatchRow): UmpireSource => {
    if (row.umpireUserId) return { id: row.umpireUserId, source: 'MATCH' };
    const id = inheritsTable(row) ? tableUmpire.get(`${row.sessionId}:${row.tableId}`) : undefined;
    return id ? { id, source: 'TABLE' } : null;
  };
  return new Map(rows.map((row) => [row.id, sourceOf(row)]));
}

/** Effective umpire per match id with the display name (2 queries at most). */
export async function effectiveUmpires(client: Client, rows: UmpireMatchRow[]): Promise<Map<string, MatchUmpireView | null>> {
  const resolved = [...(await umpireSources(client, rows))];
  const ids = [...new Set(resolved.flatMap(([, source]) => (source ? [source.id] : [])))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    for (const user of await client.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })) {
      names.set(user.id, user.name);
    }
  }
  return new Map(
    resolved.map(([matchId, source]) => [matchId, source && names.has(source.id) ? { ...source, name: names.get(source.id)! } : null]),
  );
}

export async function effectiveUmpireId(client: Client, row: UmpireMatchRow): Promise<string | null> {
  return (await effectiveUmpires(client, [row])).get(row.id)?.id ?? null;
}

/**
 * Matches an umpire may enter: chosen for them, or inherited from their table while the match is not OFFICIAL.
 * The result has a top-level OR: combine it with AND, never spread it into a where that may have its own OR.
 */
export async function umpireMatchWhere(client: Pick<Client, 'eventSessionTable'>, userId: string, eventId?: string): Promise<Prisma.MatchWhereInput> {
  // With an event, only that event's sessions: an umpire of many events would otherwise grow the OR list.
  const pairs = await client.eventSessionTable.findMany({
    where: { umpireUserId: userId, ...(eventId && { session: { eventId } }) },
    select: { sessionId: true, tableId: true },
  });
  const chosen: Prisma.MatchWhereInput = { umpireUserId: userId };
  if (pairs.length === 0) return chosen;
  return { OR: [chosen, { umpireUserId: null, status: { not: 'OFFICIAL' }, OR: pairs }] };
}
