import type { PrismaService } from '../../src/modules/prisma/prisma.service.js';

const PUBLIC_MATCH = `
  JOIN "Event" ev ON ev.id = m."eventId" JOIN "Draw" d ON d.id = m."drawId"
  WHERE ev."publishStatus" = 'PUBLISHED' AND ev."isCancelled" = false AND d.status = 'PUBLISHED'
    AND (m."resultType" IS NULL OR m."resultType" <> 'BYE') AND m.status = 'OFFICIAL' AND m."isVoided" = false`;
const ORDER = `ORDER BY m."officialAt" DESC NULLS LAST, m."eventId" ASC, m."matchNo" DESC LIMIT $2`;

const sideOf = (column: string) => `EXISTS (
    SELECT 1 FROM "Entry" e JOIN "Competitor" c ON c.id = e."competitorId" LEFT JOIN "Pair" pr ON pr.id = c."pairId"
    WHERE e.id = m."${column}" AND $1 IN (c."playerId", pr."playerAId", pr."playerBId"))`;

/** SQL equivalent of the relation-filter shape: $1 player id, $2 limit. */
export const OLD_SHAPE_SQL = `SELECT m.id FROM "Match" m ${PUBLIC_MATCH}
  AND (${sideOf('side1EntryId')} OR ${sideOf('side2EntryId')}) ${ORDER}`;

/** SQL equivalent of the entry-id shape: $1 entry ids, $2 limit. */
export const NEW_SHAPE_SQL = `SELECT m.id FROM "Match" m ${PUBLIC_MATCH}
  AND (m."side1EntryId" = ANY($1::text[]) OR m."side2EntryId" = ANY($1::text[])) ${ORDER}`;

interface PlanNode { 'Node Type': string; 'Relation Name'?: string; 'Index Name'?: string; 'Index Cond'?: string; Plans?: PlanNode[] }

function walk(node: PlanNode, out: { nodes: string[]; relationsSeqScanned: string[]; indexes: string[]; conds: string[] }): void {
  out.nodes.push(node['Node Type']);
  if (node['Node Type'] === 'Seq Scan' && node['Relation Name']) out.relationsSeqScanned.push(node['Relation Name']);
  if (node['Index Name']) out.indexes.push(node['Index Name']);
  if (node['Index Cond']) out.conds.push(node['Index Cond']);
  node.Plans?.forEach((child) => walk(child, out));
}

async function explain(prisma: PrismaService, sql: string, params: unknown[], noSeqScan: boolean) {
  const rows = await prisma.$transaction(async (tx) => {
    if (noSeqScan) await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    return tx.$queryRawUnsafe<{ 'QUERY PLAN': { Plan: PlanNode & Record<string, number>; 'Execution Time': number }[] }[]>(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, ...params);
  });
  const plan = rows[0]!['QUERY PLAN'][0]!;
  const out = { nodes: [] as string[], relationsSeqScanned: [] as string[], indexes: [] as string[], conds: [] as string[] };
  walk(plan.Plan, out);
  return { ...out, executionMs: plan['Execution Time'], sharedHit: plan.Plan['Shared Hit Blocks'], sharedRead: plan.Plan['Shared Read Blocks'] };
}

/** Plan summary with default settings and with sequential scans disabled (to show which indexes the shape can use on a tiny fixture). */
export async function explainSummary(prisma: PrismaService, sql: string, params: unknown[]) {
  return { default: await explain(prisma, sql, params, false), noSeqScan: await explain(prisma, sql, params, true) };
}

/** The side-entry predicate alone: shows which Match indexes the entry-id shape can use, independent of join order on a tiny fixture. */
export const NEW_SHAPE_SIDE_SQL = `SELECT m.id FROM "Match" m WHERE (m."side1EntryId" = ANY($1::text[]) OR m."side2EntryId" = ANY($1::text[])) LIMIT $2`;
