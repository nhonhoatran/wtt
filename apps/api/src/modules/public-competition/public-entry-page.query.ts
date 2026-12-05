import { Prisma } from '@kamito/db';
import { publicScope } from '../public-scope/public-scope.js';

/**
 * Only an already-authorized sub-event id reaches this query. Sort the public labels before LIMIT/OFFSET.
 * Teams sort by lower(name), so diacritics sort after z under C collation ('raw', today's order); 'accentInsensitive'
 * sorts them by the accent-free key (Đ/đ included) and breaks ties on the raw lowercase name.
 */
export function publicEntryPageSql(
  subEventId: string,
  stage: 'MAIN' | 'QUALIFYING',
  skip: number,
  take: number,
  teamOrder: 'raw' | 'accentInsensitive' = 'raw',
) {
  const team = teamOrder === 'raw' ? Prisma.sql`lower(t."name")` : Prisma.sql`"normalize_public_player_name"(t."name")`;
  const tieBreak = teamOrder === 'raw' ? Prisma.empty : Prisma.sql`lower(t."name") COLLATE "C" ASC,`;
  return Prisma.sql`
    SELECT e."id"
    FROM "Entry" e
    JOIN "Competitor" c ON c."id" = e."competitorId"
    LEFT JOIN "Player" p ON p."id" = c."playerId"
    LEFT JOIN "Pair" pair ON pair."id" = c."pairId"
    LEFT JOIN "Player" a ON a."id" = pair."playerAId"
    LEFT JOIN "Player" b ON b."id" = pair."playerBId"
    LEFT JOIN "Team" t ON t."id" = c."teamId"
    WHERE e."subEventId" = ${subEventId}
      AND e."stage" = ${stage}::"EntryStage"
      AND e."status" = ${publicScope.entry.status}::"EntryStatus"
    ORDER BY e."seed" ASC NULLS LAST,
      (CASE WHEN c."teamId" IS NOT NULL THEN ${team}
        WHEN c."playerId" IS NOT NULL THEN p."normalizedPublicName"
        ELSE a."normalizedPublicName" || ' / ' || b."normalizedPublicName" END) COLLATE "C" ASC,
      ${tieBreak}
      e."id" ASC
    LIMIT ${take} OFFSET ${skip}
  `;
}
