import { Prisma, type PrismaClient } from '@kamito/db';

export type TeamNameScope = { eventId: string } | { eventSlug: string } | { subEventId: string };

type RawDb = Pick<PrismaClient, '$queryRaw'>;

function scopeSql(scope: TeamNameScope): Prisma.Sql {
  if ('subEventId' in scope) return Prisma.sql`s."id" = ${scope.subEventId}`;
  if ('eventId' in scope) return Prisma.sql`s."eventId" = ${scope.eventId}`;
  return Prisma.sql`s."eventId" IN (SELECT ev."id" FROM "Event" ev WHERE ev."slug" = ${scope.eventSlug})`;
}

/**
 * Teams (entered in the scope, any entry status) whose name or English name contains the already-normalized search
 * once both sides lose case and diacritics. The SQL function is the one `normalizePersonName` is pinned to (Đ/đ, NBSP).
 * Substring match over the teams of one event or sub-event: small, scoped, and no index could serve it anyway.
 */
export async function teamIdsNamed(db: RawDb, normalized: string, scope: TeamNameScope): Promise<string[]> {
  if (!normalized) return [];
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT DISTINCT t."id"
    FROM "Team" t
    JOIN "Competitor" c ON c."teamId" = t."id"
    JOIN "Entry" e ON e."competitorId" = c."id"
    JOIN "SubEvent" s ON s."id" = e."subEventId"
    WHERE ${scopeSql(scope)}
      AND (strpos("normalize_public_player_name"(t."name"), ${normalized}) > 0
        OR strpos("normalize_public_player_name"(COALESCE(t."nameEn", '')), ${normalized}) > 0)
  `);
  return rows.map(({ id }) => id);
}
