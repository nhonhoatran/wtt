import type { Prisma } from '@kamito/db';
import { can, canEnterMatch, type MatchUmpireView, type UserRoleName } from '@kamito/shared';
import { umpireSources, type UmpireMatchRow } from '../officials/effective-umpire.js';
import { currentViewer } from '../officials/match-viewer.js';

type Client = Pick<Prisma.TransactionClient, 'eventSessionTable' | 'user'>;
type Viewer = { id: string; role: UserRoleName } | null;

export interface MatchPeopleRow extends UmpireMatchRow {
  officialById: string | null;
  amendedById: string | null;
}

export interface MatchPeople {
  umpire: MatchUmpireView | null;
  /** Whether the signed-in viewer may enter this match's result (false without a viewer). */
  canEnter: boolean;
  officialBy: { name: string } | null;
  amendedBy: { name: string } | null;
}

/** Pure: no viewer (worker, public route) never enters results; the role must also hold matches.update. */
export const viewerCanEnter = (viewer: Viewer, umpireId: string | null): boolean =>
  viewer !== null && can(viewer.role, 'matches', 'update') && canEnterMatch(viewer.role, viewer.id, umpireId);

/**
 * Umpire, canEnter and the staff names behind officialById/amendedById, for a batch of matches.
 * One table query plus one user query (umpire names and, with `names: true`, staff names together).
 */
export async function resolveMatchPeople(
  client: Client,
  rows: MatchPeopleRow[],
  options: { names: boolean; viewer?: Viewer } = { names: false },
): Promise<Map<string, MatchPeople>> {
  const viewer = options.viewer === undefined ? currentViewer() : options.viewer;
  const sources = await umpireSources(client, rows);
  const wanted = new Set<string>();
  for (const source of sources.values()) if (source) wanted.add(source.id);
  if (options.names) {
    for (const row of rows) {
      if (row.status === 'OFFICIAL' && row.officialById) wanted.add(row.officialById);
      if (row.amendedById) wanted.add(row.amendedById);
    }
  }
  const names = new Map<string, string>();
  if (wanted.size > 0) {
    for (const user of await client.user.findMany({ where: { id: { in: [...wanted] } }, select: { id: true, name: true } })) names.set(user.id, user.name);
  }
  const nameOf = (id: string | null) => (id && names.has(id) ? { name: names.get(id)! } : null);
  return new Map(
    rows.map((row) => {
      const source = sources.get(row.id) ?? null;
      const umpire = source && names.has(source.id) ? { ...source, name: names.get(source.id)! } : null;
      const official = row.status === 'OFFICIAL' ? nameOf(row.officialById) : null;
      return [row.id, { umpire, canEnter: viewerCanEnter(viewer, umpire?.id ?? null), officialBy: official, amendedBy: nameOf(row.amendedById) }];
    }),
  );
}
